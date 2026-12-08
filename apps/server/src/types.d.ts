declare module 'adm-zip' {
  export interface ZipEntryLike {
    entryName: string;
    isDirectory: boolean;
    getData(): Buffer;
  }

  export default class AdmZip {
    constructor(fileNameOrRawData?: string | Buffer);
    addLocalFolder(
      localPath: string,
      zipPath?: string,
      filter?: RegExp | ((filename: string) => boolean),
    ): void;
    addLocalFile(
      localPath: string,
      zipPath?: string,
      zipName?: string,
      comment?: string,
    ): void;
    addFile(entryName: string, data: Buffer, comment?: string, attr?: number): void;
    toBuffer(): Buffer;
    getEntries(): ZipEntryLike[];
  }
}

declare module 'node-notifier' {
  export interface NotificationOptions {
    title?: string;
    message: string;
    sound?: boolean | string;
    wait?: boolean;
    appID?: string;
    [key: string]: unknown;
  }

  export interface Notifier {
    notify(
      notification: NotificationOptions,
      callback?: (err: Error | null, response: string, metadata?: unknown) => void,
    ): void;
  }

  const notifier: Notifier;
  export default notifier;
}
