import { Compass, Settings2 } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/feedback/states";
import { buttonVariants } from "@/components/ui/button";

export function NotFoundPage() {
  return (
    <EmptyState icon={Compass} title="Página não encontrada" description="O endereço acessado não existe no Lion CRM.">
      <Link to="/" className={buttonVariants({ variant: "secondary" })}>Ir para a visão geral</Link>
    </EmptyState>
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
