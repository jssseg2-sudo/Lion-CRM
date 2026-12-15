import { ChevronDown, Columns3, SlidersHorizontal } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import type { Pipeline } from "../types";

/** Botão do funil aberto ("Funil: Vendas"); ao tocar, lista os funis para trocar e, para a gestão, leva à configuração. */
export function FunnelMenu({ pipelines, current, onChange, canConfigure = false }: {
  pipelines: Pipeline[];
  current: Pipeline;
  onChange: (id: string) => void;
  canConfigure?: boolean;
}) {
  return (
    <Menu>
      <MenuTrigger render={<Button variant="secondary" className="min-w-0 max-sm:h-11 max-sm:flex-1 max-sm:justify-between max-sm:px-3 sm:max-w-52 xl:max-w-96 min-[112.5rem]:max-w-60" />}>
        <span className="flex min-w-0 flex-col items-start leading-tight sm:flex-row sm:items-center sm:gap-1.5">
          <span className="text-[11px] text-muted-foreground sm:text-sm">Funil:</span>
          <span className="max-w-full truncate font-semibold">{current.name}</span>
        </span>
        <ChevronDown aria-hidden />
      </MenuTrigger>
      <MenuContent align="start" className="max-h-(--available-height) w-64 max-w-[calc(100vw-2rem)] overflow-y-auto">
        <MenuRadioGroup value={current.id} onValueChange={(id) => onChange(id as string)}>
          {pipelines.map((p) => (
            <MenuRadioItem key={p.id} value={p.id}>
              <span className="min-w-0 break-words">
                {p.name}
                {p.is_active ? null : <span className="font-normal text-muted-foreground"> (desativado)</span>}
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        {/* Sempre à mão: o Resumo, onde também estão estes atalhos, começa fechado. */}
        {canConfigure ? (
          <>
            <MenuSeparator />
            <MenuItem className="py-2.5" render={<Link to="/configuracoes/fluxos" />}><Columns3 aria-hidden /> Funis e colunas</MenuItem>
            <MenuItem className="py-2.5" render={<Link to="/configuracoes/fluxos/regras" />}><SlidersHorizontal aria-hidden /> Regras do funil</MenuItem>
          </>
        ) : null}
      </MenuContent>
    </Menu>
  );
}
