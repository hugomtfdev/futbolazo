import { Newspaper, X } from 'lucide-react';
import { type NewspaperEdition } from '@/simulation/newspaper';

interface NewspaperModalProps {
  edition: NewspaperEdition;
  onClose: () => void;
}

export function NewspaperModal({ edition, onClose }: NewspaperModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg overflow-hidden rounded-md border-2 border-[#334155] bg-[#f8f5ec] text-[#111827] shadow-2xl">
        <div className="flex items-center justify-between border-b-2 border-[#111827] bg-[#1e293b] px-4 py-2 text-white">
          <div className="flex items-center gap-2">
            <Newspaper className="h-4 w-4 text-[#facc15]" />
            <span className="font-serif text-base font-black tracking-widest">
              {edition.paperName}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-[#facc15] px-2 py-0.5 text-[10px] font-black text-[#111827]">
              RODADA {edition.round}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded bg-white/10 p-1 text-white hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-3 p-4">
          <div className="border-b border-[#cbd5e1] pb-2.5 text-center">
            <h2 className="text-lg font-black leading-tight tracking-tight text-[#0f172a]">
              {edition.mainHeadline}
            </h2>
            <p className="mt-1 text-xs font-bold text-[#475569]">
              {edition.subHeadline}
            </p>
          </div>

          <div className="rounded border border-[#15803d]/35 bg-[#dcfce7]/70 px-3 py-2 text-xs font-bold text-[#14532d]">
            ★ {edition.playerSpotlight}
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-black uppercase tracking-wider text-[#64748b]">
              Giro da Série D
            </p>
            {edition.roundHighlights.map((line, i) => (
              <p
                key={i}
                className="rounded border border-[#e2e8f0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1e293b]"
              >
                • {line}
              </p>
            ))}
          </div>

          <div className="pt-1 text-right">
            <button
              type="button"
              onClick={onClose}
              className="nss-btn nss-btn-active rounded px-4 py-1.5 text-xs font-black text-[#0f2910]"
            >
              Fechar Edição
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
