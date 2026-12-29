import { useChat } from "#app/chat.ts";
import { ChatIcon, NextIcon } from "#app/ui/icons.tsx";
import { Link } from "#app/ui/link.tsx";

const WORDS = {
  new: { title: "Hỏi thêm về hôm nay", note: "hay bất cứ điều gì" },
  answering: { title: "Đang trả lời bạn…", note: "Chạm để xem" },
  open: { title: "Trò chuyện tiếp", note: "Cuộc trò chuyện vẫn còn đây" },
} as const;

/** The way into the chat, right after the message people have questions about. */
export function AskLink() {
  const { messages, status } = useChat();
  const started = status === "idle" ? "open" : "answering";
  const { title, note } = WORDS[messages.length === 0 ? "new" : started];
  return (
    <Link to="/tro-chuyen" className="ask-link">
      <span className="ask-icon">
        <ChatIcon size={22} weight={2.2} />
      </span>
      <span className="ask-words">
        <span className="ask-title">{title}</span> <span className="ask-note">{note}</span>
      </span>
      <NextIcon size={18} weight={2.4} />
    </Link>
  );
}
