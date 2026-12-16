import { useEffect, useState } from 'react';
import { FolderOpen, Sparkles, X } from 'lucide-react';
import { useVaultActions, useVaultData } from '../context/VaultContext';

export function VaultOnboardingBanner() {
  const { loading, projects, tasks, notes, sprints, systemInfo } = useVaultData();
  const { switchVault } = useVaultActions();

  const [dismissed, setDismissed] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDismissed(false);
    setError(null);
  }, [systemInfo?.vault_path]);

  const isEmpty =
    !loading &&
    projects.length === 0 &&
    tasks.length === 0 &&
    notes.length === 0 &&
    sprints.length === 0;

  if (!isEmpty || dismissed) {
    return null;
  }

  const handleChooseVault = () => {
    window.dispatchEvent(new CustomEvent('ownbrain:open-settings'));
  };

  const handleLoadDemo = async () => {
    if (seeding) {
      return;
    }
    setSeeding(true);
    setError(null);
    try {
      await switchVault({ seed_demo: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load demo workspace');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div
      data-testid="vault-onboarding-banner"
      role="region"
      aria-label="Empty vault onboarding"
      className="my-5 flex items-start justify-between gap-4 rounded-[6px] border border-[#2f2f2f] bg-[#202020] p-4 font-mono"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border border-[#2f2f2f] bg-[#252525] text-[#2383e2]">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-relaxed text-[#e8e8e8]">
            This vault is empty. Pick an existing Markdown folder or load a sample workspace to explore OwnBrain.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="onboarding-choose-vault-btn"
              onClick={handleChooseVault}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#373737] bg-[#252525] px-3 py-1.5 text-[12px] font-medium text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2f2f2f] disabled:opacity-50"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#9b9b9b]" aria-hidden="true" />
              Choose Vault Folder
            </button>
            <button
              type="button"
              data-testid="onboarding-load-demo-btn"
              onClick={() => void handleLoadDemo()}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2383e2] px-3 py-1.5 text-[12px] font-medium text-white transition-colors duration-120 hover:bg-[#1b74ce] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {seeding ? 'Loading Demo...' : 'Load Demo Workspace'}
            </button>
          </div>
          {error && (
            <p className="mt-2 text-[12px] text-[#eb5757]">{error}</p>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss onboarding banner"
        className="shrink-0 rounded-[4px] p-1 text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2f2f2f] hover:text-[#e8e8e8]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
