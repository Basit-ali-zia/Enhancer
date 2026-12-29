import { useEffect, useState } from 'react';
import { Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { useStudio } from './store/studio';
import { TopBar } from './components/TopBar';
import { SourcePanel } from './components/SourcePanel';
import { CompareViewer } from './components/CompareViewer';
import { ControlsPanel } from './components/ControlsPanel';
import { WorkspaceDock } from './components/WorkspaceDock';
import { EngineDialog } from './components/EngineDialog';
import { Toasts } from './components/Toasts';
import { Button } from './components/ui';

export default function App() {
  const init = useStudio((state) => state.init);
  const bootError = useStudio((state) => state.bootError);
  const capabilities = useStudio((state) => state.capabilities);
  const [engineOpen, setEngineOpen] = useState(false);

  useEffect(() => {
    void init();
  }, [init]);

  return (
    <div className="relative min-h-screen">
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-[240px] left-[18%] h-[520px] w-[760px] rounded-full bg-accent/[0.055] blur-[130px]" />
        <div className="absolute -right-[180px] top-[150px] h-[460px] w-[540px] rounded-full bg-accent-mint/[0.028] blur-[120px]" />
        <div className="absolute bottom-[-260px] left-[35%] h-[480px] w-[640px] rounded-full bg-accent/[0.035] blur-[140px]" />
        <div className="noise-overlay absolute inset-0" />
      </div>

      <TopBar onOpenEngine={() => setEngineOpen(true)} />

      <main className="mx-auto w-full max-w-[1840px] px-4 pb-8 pt-4 lg:px-6">
        {bootError ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent-rose/18 bg-accent-rose/[0.055] px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-rose" />
              <span className="text-[10.5px] font-medium text-accent-rose/85">API offline</span>
              <span className="truncate text-[9.5px] text-white/30">{bootError}</span>
            </div>
            <Button variant="ghost" size="sm" icon={RefreshCw} onClick={() => void init()}>
              Retry
            </Button>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[318px_minmax(0,1fr)] xl:grid-cols-[318px_minmax(0,1fr)_382px]">
          <div className="animate-rise-in">
            <SourcePanel />
          </div>
          <div className="animate-rise-in" style={{ animationDelay: '60ms' }}>
            <CompareViewer />
          </div>
          <div className="animate-rise-in lg:col-span-2 xl:col-span-1" style={{ animationDelay: '120ms' }}>
            <ControlsPanel onOpenEngine={() => setEngineOpen(true)} />
          </div>
        </div>

        <div className="animate-rise-in" style={{ animationDelay: '160ms' }}>
          <WorkspaceDock />
        </div>

        <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 px-1 text-[8.5px] text-white/20">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3 w-3 text-accent-mint/35" strokeWidth={1.8} />
              Local-first · source files preserved
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-2.5 w-2.5 text-white/20" strokeWidth={2} />
              Neural features locked until a real adapter is installed
            </span>
          </div>
          <span className="mono">
            LUMEN v1.0 · {capabilities?.ffmpeg.version ? capabilities.ffmpeg.version.split(' ')[2] : 'engine pending'}
          </span>
        </footer>
      </main>

      <EngineDialog open={engineOpen} onClose={() => setEngineOpen(false)} />
      <Toasts />
    </div>
  );
}
