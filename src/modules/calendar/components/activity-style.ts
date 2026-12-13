import { CircleDot, FileText, Handshake, HardHat, MessageCircle, Phone, PhoneForwarded, Users, type LucideIcon } from "lucide-react";
import type { ActivityType } from "@/core/shared/activities";

/**
 * Ícone e cor de cada tipo (tokens `--activity-*`). O vermelho fica reservado
 * para atraso, por isso nenhum tipo o usa. Classes escritas por extenso para o Tailwind.
 */
export const ACTIVITY_STYLE: Record<ActivityType, { icon: LucideIcon; text: string; bar: string }> = {
  call: { icon: Phone, text: "text-activity-call", bar: "border-l-activity-call" },
  whatsapp: { icon: MessageCircle, text: "text-activity-whatsapp", bar: "border-l-activity-whatsapp" },
  meeting: { icon: Users, text: "text-activity-meeting", bar: "border-l-activity-meeting" },
  technical_visit: { icon: HardHat, text: "text-activity-visit", bar: "border-l-activity-visit" },
  proposal_delivery: { icon: FileText, text: "text-activity-proposal", bar: "border-l-activity-proposal" },
  negotiation: { icon: Handshake, text: "text-activity-negotiation", bar: "border-l-activity-negotiation" },
  follow_up: { icon: PhoneForwarded, text: "text-activity-follow-up", bar: "border-l-activity-follow-up" },
  other: { icon: CircleDot, text: "text-activity-other", bar: "border-l-activity-other" },
};
