use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, RunEvent, WindowEvent};

struct ServerChild(Mutex<Option<Child>>);

fn kill_server_child(app: &AppHandle) {
    if let Some(state) = app.try_state::<ServerChild>() {
        if let Ok(mut guard) = state.0.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn pick_port() -> u16 {
    if let Ok(listener) = TcpListener::bind(("127.0.0.1", 4747)) {
        let port = listener.local_addr().map(|addr| addr.port()).unwrap_or(4747);
        drop(listener);
        return port;
    }

    if let Ok(listener) = TcpListener::bind(("127.0.0.1", 0)) {
        let port = listener.local_addr().map(|addr| addr.port()).unwrap_or(4747);
        drop(listener);
        return port;
    }

    4747
}

fn resolve_resource_candidate(resource_dir: &Path, candidates: &[&str]) -> Option<PathBuf> {
    for rel in candidates {
        let candidate = resource_dir.join(rel);
        if candidate.exists() {
            return Some(candidate);
        }
    }
    None
}

fn spawn_sidecar_server(resource_dir: &Path, port: u16) -> Option<Child> {
    let node_bin = resolve_resource_candidate(
        resource_dir,
        &["resources/node/node.exe", "node/node.exe"],
    )
    .unwrap_or_else(|| PathBuf::from("node"));

    let server_script = resolve_resource_candidate(
        resource_dir,
        &["resources/server/server.mjs", "server/server.mjs"],
    )?;

    let web_dir = resolve_resource_candidate(resource_dir, &["resources/web", "web"]);

    let mut cmd = Command::new(&node_bin);
    cmd.arg(&server_script)
        .arg("--port")
        .arg(port.to_string())
        .env("PORT", port.to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    if let Some(ref web_path) = web_dir {
        cmd.arg("--web-dist").arg(web_path);
    }

    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd.spawn().ok()
}

fn wait_and_navigate(app_handle: AppHandle, port: u16) {
    std::thread::spawn(move || {
        let addr_str = format!("127.0.0.1:{port}");
        let sock_addr: Option<SocketAddr> = addr_str.parse().ok();
        let request = format!(
            "GET /api/system/info HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
        );

        let mut ready = false;
        if let Some(target) = sock_addr {
            for _ in 0..60 {
                if let Ok(mut stream) =
                    TcpStream::connect_timeout(&target, Duration::from_millis(250))
                {
                    let _ = stream.set_read_timeout(Some(Duration::from_millis(250)));
                    let _ = stream.set_write_timeout(Some(Duration::from_millis(250)));
                    if stream.write_all(request.as_bytes()).is_ok() {
                        let mut buf = [0u8; 512];
                        if let Ok(bytes_read) = stream.read(&mut buf) {
                            let response = String::from_utf8_lossy(&buf[..bytes_read]);
                            if response.contains("200 OK") {
                                ready = true;
                                break;
                            }
                        }
                    }
                }
                std::thread::sleep(Duration::from_millis(250));
            }
        }

        if ready {
            if let Some(window) = app_handle.get_webview_window("main") {
                if let Ok(url) = format!("http://127.0.0.1:{port}").parse() {
                    let _ = window.navigate(url);
                }
            }
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(ServerChild(Mutex::new(None)))
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let port = pick_port();

            if let Ok(resource_dir) = app.path().resource_dir() {
                if let Some(child) = spawn_sidecar_server(&resource_dir, port) {
                    if let Ok(mut guard) = app.state::<ServerChild>().0.lock() {
                        *guard = Some(child);
                    }
                }
            }

            wait_and_navigate(app.handle().clone(), port);

            let open_item = MenuItem::with_id(app, "open", "Open OwnBrain", true, None::<&str>)?;
            let settings_item =
                MenuItem::with_id(app, "settings", "Vault Settings...", true, None::<&str>)?;
            let separator = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit OwnBrain", true, None::<&str>)?;
            let tray_menu =
                Menu::with_items(app, &[&open_item, &settings_item, &separator, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("ownbrain-tray")
                .menu(&tray_menu)
                .tooltip("OwnBrain")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => {
                        show_main_window(app);
                    }
                    "settings" => {
                        show_main_window(app);
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.eval(
                                "window.dispatchEvent(new CustomEvent('ownbrain:open-settings'))",
                            );
                        }
                    }
                    "quit" => {
                        kill_server_child(app);
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            tray_builder.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building OwnBrain desktop application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            kill_server_child(app_handle);
        }
    });
}
