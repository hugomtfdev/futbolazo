import { useEffect, useState } from 'react';
import { CheckCircle2, Handshake, Minus, Plus, X, XCircle } from 'lucide-react';
import {
  ALL_CLUBS,
  DIVISION_META,
  getClubById,
} from '@/data/brazilianLeague';
import { formatBrl } from '@/simulation/career';
import {
  computeNetSigningBonus,
  getAgentById,
  type AgentTierId,
  type CounterOfferTerms,
  type TransferOffer,
} from '@/simulation/transfers';

interface TransferNegotiationModalProps {
  offer: TransferOffer;
  agentId: AgentTierId;
  onCounter: (terms: CounterOfferTerms) => void;
  onAccept: () => void;
  onReject: () => void;
  onClose: () => void;
}

export function TransferNegotiationModal({
  offer,
  agentId,
  onCounter,
  onAccept,
  onReject,
  onClose,
}: TransferNegotiationModalProps) {
  const [wage, setWage] = useState(offer.offeredWage);
  const [goalBonus, setGoalBonus] = useState(offer.offeredGoalBonus);
  const [signingBonus, setSigningBonus] = useState(offer.offeredSigningBonus);
  const [seasons, setSeasons] = useState(offer.contractSeasons);

  useEffect(() => {
    setWage(offer.offeredWage);
    setGoalBonus(offer.offeredGoalBonus);
    setSigningBonus(offer.offeredSigningBonus);
    setSeasons(offer.contractSeasons);
  }, [offer.offeredWage, offer.offeredGoalBonus, offer.offeredSigningBonus, offer.contractSeasons]);

  const club = getClubById(offer.clubId, ALL_CLUBS);
  const agent = getAgentById(agentId);
  const { net: netSigning, commission } = computeNetSigningBonus(
    offer.offeredSigningBonus,
    agentId,
  );
  const isClosed =
    offer.status === 'withdrawn' ||
    offer.status === 'rejected' ||
    offer.status === 'accepted';
  const hasChangedTerms =
    wage !== offer.offeredWage ||
    goalBonus !== offer.offeredGoalBonus ||
    signingBonus !== offer.offeredSigningBonus ||
    seasons !== offer.contractSeasons;

  const wageStep = offer.division === 'A' ? 250 : offer.division === 'B' ? 150 : 50;
  const bonusStep = offer.division === 'A' ? 50 : 20;
  const signingStep = offer.division === 'A' ? 1_000 : offer.division === 'B' ? 500 : 200;

  const patiencePct = Math.round((offer.patience / Math.max(1, offer.maxPatience)) * 100);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-2xl overflow-hidden rounded-lg border-2 border-[#64748b] bg-[#e2e8f0] shadow-2xl">
        {/* Cabeçalho */}
        <div className="nss-dark-bar flex items-center justify-between px-4 py-3 text-white">
          <div className="flex items-center gap-3">
            {club && (
              <span
                className="inline-flex h-9 w-12 items-center justify-center rounded border border-white/30 text-xs font-black"
                style={{
                  backgroundColor: club.primaryColor,
                  color: club.secondaryColor,
                }}
              >
                {club.shortName}
              </span>
            )}
            <div>
              <p className="text-base font-black leading-tight">
                {offer.isRenewal ? 'Renovação de Contrato' : 'Negociação de Transferência'} •{' '}
                {offer.clubName}
              </p>
              <p className="text-xs font-semibold text-slate-300">
                {DIVISION_META[offer.division].name} • OVR {offer.clubOverall} • Agente: {agent.name} ({agent.commissionPct}% comissão)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          {/* Resposta da diretoria + Paciência */}
          <div className="rounded border border-[#94a3b8] bg-white p-3">
            <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-[#334155]">
              <span>POSIÇÃO DA DIRETORIA</span>
              <span>
                Paciência: {offer.patience}/{offer.maxPatience}
              </span>
            </div>
            <div className="my-1.5 h-2.5 w-full overflow-hidden rounded-sm border border-[#475569] bg-[#334155]">
              <div
                className={`h-full transition-all ${
                  patiencePct > 50
                    ? 'nss-green-fill'
                    : patiencePct > 25
                      ? 'bg-[#facc15]'
                      : 'nss-red-fill'
                }`}
                style={{ width: `${patiencePct}%` }}
              />
            </div>
            <p className="text-sm font-bold text-[#0f172a]">
              “{offer.lastClubResponse}”
            </p>
          </div>

          {/* Termos editáveis para contraproposta */}
          <div className="grid gap-3 sm:grid-cols-2">
            {/* Salário Semanal */}
            <div className="rounded border border-[#94a3b8] bg-white p-3">
              <div className="flex items-center justify-between text-xs font-extrabold text-[#475569]">
                <span>Salário Semanal</span>
                <span className="text-[#15803d]">Atual: {formatBrl(offer.offeredWage)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isClosed}
                  onClick={() => setWage((w) => Math.max(200, w - wageStep))}
                  className="nss-btn rounded p-1.5 disabled:opacity-40"
                >
                  <Minus className="h-4 w-4 text-[#0f172a]" />
                </button>
                <span className="text-lg font-black text-[#0f172a] tabular-nums">
                  {formatBrl(wage)}
                </span>
                <button
                  type="button"
                  disabled={isClosed}
                  onClick={() => setWage((w) => w + wageStep)}
                  className="nss-btn rounded p-1.5 disabled:opacity-40"
                >
                  <Plus className="h-4 w-4 text-[#0f172a]" />
                </button>
              </div>
            </div>

            {/* Bônus por Gol */}
            <div className="rounded border border-[#94a3b8] bg-white p-3">
              <div className="flex items-center justify-between text-xs font-extrabold text-[#475569]">
                <span>Bônus por Gol</span>
                <span className="text-[#15803d]">Atual: {formatBrl(offer.offeredGoalBonus)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isClosed}
                  onClick={() => setGoalBonus((b) => Math.max(0, b - bonusStep))}
                  className="nss-btn rounded p-1.5 disabled:opacity-40"
                >
                  <Minus className="h-4 w-4 text-[#0f172a]" />
                </button>
                <span className="text-lg font-black text-[#0f172a] tabular-nums">
                  {formatBrl(goalBonus)}
                </span>
                <button
                  type="button"
                  disabled={isClosed}
                  onClick={() => setGoalBonus((b) => b + bonusStep)}
                  className="nss-btn rounded p-1.5 disabled:opacity-40"
                >
                  <Plus className="h-4 w-4 text-[#0f172a]" />
                </button>
              </div>
            </div>

            {/* Luvas */}
            <div className="rounded border border-[#94a3b8] bg-white p-3">
              <div className="flex items-center justify-between text-xs font-extrabold text-[#475569]">
                <span>Luvas na Assinatura</span>
                <span className="text-[#15803d]">Atual: {formatBrl(offer.offeredSigningBonus)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isClosed}
                  onClick={() => setSigningBonus((s) => Math.max(0, s - signingStep))}
                  className="nss-btn rounded p-1.5 disabled:opacity-40"
                >
                  <Minus className="h-4 w-4 text-[#0f172a]" />
                </button>
                <span className="text-lg font-black text-[#0f172a] tabular-nums">
                  {formatBrl(signingBonus)}
                </span>
                <button
                  type="button"
                  disabled={isClosed}
                  onClick={() => setSigningBonus((s) => s + signingStep)}
                  className="nss-btn rounded p-1.5 disabled:opacity-40"
                >
                  <Plus className="h-4 w-4 text-[#0f172a]" />
                </button>
              </div>
            </div>

            {/* Duração do Contrato */}
            <div className="rounded border border-[#94a3b8] bg-white p-3">
              <div className="flex items-center justify-between text-xs font-extrabold text-[#475569]">
                <span>Duração do Contrato</span>
                <span className="text-[#15803d]">Atual: {offer.contractSeasons} anos</span>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {[1, 2, 3, 4].map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    disabled={isClosed}
                    onClick={() => setSeasons(yr)}
                    className={`nss-btn rounded py-1.5 text-sm font-black disabled:opacity-40 ${
                      seasons === yr ? 'nss-btn-active text-[#0f2910]' : 'text-[#334155]'
                    }`}
                  >
                    {yr}a
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Resumo financeiro líquido */}
          <div className="rounded border border-[#cbd5e1] bg-[#f8fafc] px-3.5 py-2 text-xs font-bold text-[#334155]">
            Ao assinar nos termos atuais do clube, você recebe{' '}
            <strong className="text-[#15803d]">{formatBrl(netSigning)}</strong> de luvas
            líquidas
            {commission > 0
              ? ` (já descontando ${formatBrl(commission)} de comissão para ${agent.name})`
              : ' (sem comissão de agente)'}
            .
          </div>

          {/* Ações */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={isClosed}
              onClick={onReject}
              className="nss-btn flex items-center gap-1.5 rounded px-3.5 py-2 text-xs font-extrabold text-[#b91c1c] disabled:opacity-40"
            >
              <XCircle className="h-4 w-4" />
              Recusar
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isClosed || !hasChangedTerms}
                onClick={() =>
                  onCounter({
                    wage,
                    goalBonus,
                    signingBonus,
                    contractSeasons: seasons,
                  })
                }
                className="nss-btn flex items-center gap-1.5 rounded px-4 py-2 text-xs sm:text-sm font-extrabold text-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Handshake className="h-4 w-4" />
                Enviar Contraproposta
              </button>

              <button
                type="button"
                disabled={isClosed}
                onClick={onAccept}
                className="nss-btn nss-btn-active flex items-center gap-1.5 rounded px-4 py-2 text-xs sm:text-sm font-black text-[#0f2910] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <CheckCircle2 className="h-4 w-4 text-[#16a34a]" />
                Aceitar &amp; Assinar
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
