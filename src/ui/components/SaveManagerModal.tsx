import { useRef, useState } from 'react';
import { Download, Save, Trash2, Upload, X } from 'lucide-react';
import { formatBrl } from '@/simulation/career';
import { type SaveSlotId, type SaveSlotSummary } from '@/simulation/saveSystem';

interface SaveManagerModalProps {
  activeSlotId: SaveSlotId;
  hasActiveCareer: boolean;
  slots: SaveSlotSummary[];
  onSaveSlot: (slotId: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
  onExportJson: () => string | null;
  onImportJson: (
    rawText: string,
    targetSlotId: SaveSlotId,
  ) => { ok: boolean; error?: string };
  onClose: () => void;
}

export function SaveManagerModal({
  activeSlotId,
  hasActiveCareer,
  slots,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onExportJson,
  onImportJson,
  onClose,
}: SaveManagerModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleExport = () => {
    const json = onExportJson();
    if (!json) {
      setStatusMsg('Nenhuma carreira ativa para exportar.');
      return;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `futbolazo-${activeSlotId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(`Backup exportado (futbolazo-${activeSlotId}.json)!`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = onImportJson(text, activeSlotId);
    if (res.ok) {
      setStatusMsg(`Save importado com sucesso no ${activeSlotId.toUpperCase()}!`);
      onClose();
    } else {
      setStatusMsg(res.error ?? 'Erro ao importar JSON.');
    }
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg overflow-hidden rounded-md border-2 border-[#64748b] bg-[#e2e8f0] shadow-2xl">
        <div className="nss-silver-bar flex items-center justify-between px-3 py-2">
          <div className="flex items-center gap-1.5 text-sm font-black text-[#0f172a]">
            <Save className="h-4 w-4 text-[#15803d]" />
            <span>Gerenciador de Saves (3 Slots + JSON)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="nss-btn rounded p-1 text-[#334155]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5 p-3">
          {statusMsg && (
            <div className="rounded border border-[#16a34a]/50 bg-[#14261c] px-3 py-1.5 text-center text-xs font-bold text-[#86efac]">
              {statusMsg}
            </div>
          )}

          <div className="space-y-2">
            {slots.map((slot, idx) => {
              const isCurrent = slot.slotId === activeSlotId;
              return (
                <div
                  key={slot.slotId}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 ${
                    isCurrent
                      ? 'border-[#15803d] bg-[#dcfce7]/90'
                      : 'border-[#94a3b8] bg-white'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-[#1e293b] px-1.5 py-0.5 text-[10px] font-black text-white">
                        SLOT {idx + 1}
                      </span>
                      {isCurrent && (
                        <span className="text-[10px] font-black text-[#15803d]">
                          • ATIVO
                        </span>
                      )}
                    </div>
                    {slot.empty ? (
                      <p className="mt-0.5 text-xs font-semibold text-[#64748b]">
                        Espaço vazio
                      </p>
                    ) : (
                      <div className="mt-0.5">
                        <p className="truncate text-xs font-black text-[#0f172a]">
                          {slot.playerName} • {slot.clubName} ({slot.clubShortName})
                        </p>
                        <p className="text-[10px] font-bold text-[#475569]">
                          Série {slot.division ?? 'D'} {slot.seasonYear} • Rodada {slot.round} • OVR {slot.overall} •{' '}
                          {formatBrl(slot.money ?? 0)}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {hasActiveCareer && (
                      <button
                        type="button"
                        onClick={() => {
                          onSaveSlot(slot.slotId);
                          setStatusMsg(`Carreira salva no Slot ${idx + 1}!`);
                        }}
                        className="nss-btn rounded px-2.5 py-1 text-[11px] font-extrabold text-[#15803d]"
                      >
                        Salvar
                      </button>
                    )}
                    {!slot.empty && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onLoadSlot(slot.slotId);
                            onClose();
                          }}
                          className="nss-btn nss-btn-active rounded px-2.5 py-1 text-[11px] font-black text-[#0f2910]"
                        >
                          Carregar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteSlot(slot.slotId);
                            setStatusMsg(`Slot ${idx + 1} apagado.`);
                          }}
                          title="Apagar slot"
                          className="nss-btn rounded p-1 text-[#b91c1c]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#cbd5e1] pt-2.5">
            <button
              type="button"
              disabled={!hasActiveCareer}
              onClick={handleExport}
              className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-extrabold ${
                hasActiveCareer
                  ? 'nss-btn text-[#1f2937]'
                  : 'cursor-not-allowed border border-[#94a3b8] bg-[#cbd5e1] text-[#64748b]'
              }`}
            >
              <Download className="h-3.5 w-3.5 text-[#15803d]" />
              Exportar JSON
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="nss-btn flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-extrabold text-[#1f2937]"
            >
              <Upload className="h-3.5 w-3.5 text-[#2563eb]" />
              Importar JSON (no {activeSlotId.toUpperCase()})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
