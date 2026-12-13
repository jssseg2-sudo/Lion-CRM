import { Compass, RotateCw, Settings2 } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState, ErrorState } from "@/components/feedback/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function NotFoundPage() {
  return (
    <EmptyState icon={Compass} title="Página não encontrada" description="O endereço acessado não existe no Lion CRM.">
      <Link to="/" className={buttonVariants({ variant: "secondary" })}>Ir para a visão geral</Link>
    </EmptyState>
  );
}

/**
 * Rede de proteção do roteador: se uma tela falhar ao desenhar, mostra isto no lugar do
 * erro técnico. Dentro do layout o menu continua; `fullScreen` é para fora dele.
 */
export function RouteErrorPage({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div className={cn("w-full", fullScreen && "mx-auto flex min-h-dvh max-w-xl items-center bg-background p-4")}>
      <div className="w-full">
        <ErrorState title="Esta tela não abriu" description="Algo deu errado ao mostrar a página. Recarregue ou volte para o início.">
          <div className="flex flex-col gap-2 self-stretch sm:flex-row sm:justify-center sm:self-center">
            <Button variant="accent" className="h-11" onClick={() => window.location.reload()}><RotateCw /> Recarregar</Button>
            {/* Carrega a página do zero, para não sobrar o estado que causou o erro. */}
            <Button variant="secondary" className="h-11" onClick={() => window.location.assign("/")}>Voltar ao início</Button>
          </div>
        </ErrorState>
      </div>
    </div>
  );
}

/** Exibida quando faltam as variáveis VITE_SUPABASE_* (nenhum cliente falso é criado). */
export function MissingConfigPage({ problems }: { problems: string[] }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl items-center p-6">
      <EmptyState
        icon={Settings2}
        title="Configuração do Supabase pendente"
        description={
          <div className="text-left">
            <ul className="list-disc space-y-1 pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
            <p className="mt-3">Copie <code>.env.example</code> para <code>.env.local</code>, preencha com o projeto de desenvolvimento e reinicie <code>npm run dev</code>.</p>
          </div>
        }
      />
    </div>
  );
}
