/**
 * Espaço no cabeçalho para os controles de uma tela (ex.: o Funil leva o
 * seletor, os botões e os filtros para lá, e o quadro ganha altura).
 */
import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const HeaderSlotContext = createContext<{ node: HTMLElement | null; setNode: (node: HTMLElement | null) => void }>({
  node: null,
  setNode: () => {},
});

export function HeaderSlotProvider({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  return <HeaderSlotContext value={{ node, setNode }}>{children}</HeaderSlotContext>;
}

/** Onde o conteúdo aparece. Não cria caixa própria: os filhos entram direto na linha do cabeçalho. */
export function HeaderSlot() {
  const { setNode } = useContext(HeaderSlotContext);
  return <div ref={setNode} className="contents" />;
}

/** Usado pela tela: desenha os filhos dentro do cabeçalho. */
export function HeaderContent({ children }: { children: ReactNode }) {
  const { node } = useContext(HeaderSlotContext);
  return node ? createPortal(children, node) : null;
}
