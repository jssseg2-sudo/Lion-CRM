import { CornerDownRight, CornerUpLeft } from "lucide-react";
import { useCardLinks } from "../hooks/use-funnels";
import type { CardLink } from "../services/pipelines-service";
import type { Opportunity } from "../types";

/** "Veio de…" e "Enviado para…", com atalho para o outro card. */
export function CardLinks({ opp, onOpenCard }: { opp: Opportunity; onOpenCard: (id: string) => void }) {
  const links = useCardLinks(opp);
  if (links.error && !links.data) {
    return (
      <p className="text-xs text-warning">
        Não foi possível ler as ligações deste card.{" "}
        <button type="button" className="font-medium underline underline-offset-4" onClick={() => links.refetch()}>Tentar de novo</button>
      </p>
    );
  }
  const origin = links.data?.origin;
  const sent = links.data?.sent ?? [];
  const hiddenOrigin = Boolean(links.data && !origin && opp.origin_opportunity_id);
  if (!origin && !hiddenOrigin && sent.length === 0) return null;
  return (
    <ul aria-label="Ligações do card" className="flex flex-col gap-1 text-sm">
      {origin ? <LinkRow label="Veio de" icon={CornerUpLeft} link={origin} onOpenCard={onOpenCard} /> : null}
      {hiddenOrigin ? <li className="text-muted-foreground">Veio de um card que você não vê.</li> : null}
      {sent.map((l) => <LinkRow key={l.id} label="Enviado para" icon={CornerDownRight} link={l} onOpenCard={onOpenCard} />)}
    </ul>
  );
}

function LinkRow({ label, icon: Icon, link, onOpenCard }: {
  label: string; icon: typeof CornerUpLeft; link: CardLink; onOpenCard: (id: string) => void;
}) {
  const text = `${link.pipeline?.name ?? "outro funil"} · ${link.title}`;
  return (
    <li className="flex min-w-0 items-center gap-1.5">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="shrink-0 text-muted-foreground">{label}:</span>
      {link.archived_at ? (
        <span className="truncate">{text} (arquivado)</span>
      ) : (
        <button type="button" onClick={() => onOpenCard(link.id)}
          className="min-w-0 truncate rounded py-1 text-left font-medium text-primary underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-accent">
          {text}
        </button>
      )}
    </li>
  );
}
