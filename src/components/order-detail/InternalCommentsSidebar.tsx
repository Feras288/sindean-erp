"use client";

import React, { useMemo, useState } from "react";
import { AtSign, Lock, MessageSquarePlus, Reply, Send, X } from "lucide-react";
import { formatRiyadhDateTime } from "@/domain/orders/constants";
import {
  MENTION_STAFF_LIST,
  ORDER_DETAIL_ROLE_PERMISSIONS,
} from "@/domain/order-detail/constants";
import type {
  Order360InternalComment,
  OrderDetailRoleKey,
} from "@/domain/order-detail/types";

interface Props {
  comments: Order360InternalComment[];
  role: OrderDetailRoleKey;
  darkMode: boolean;
  busy: boolean;
  onClose?: () => void;
  onPostComment: (bodyAr: string, replyToId?: string | null) => Promise<void>;
}

function renderWithMentions(bodyAr: string) {
  const parts = bodyAr.split(/(@[\u0600-\u06FFa-zA-Z0-9_]+)/g);
  return parts.map((part, idx) =>
    part.startsWith("@") ? (
      <span
        key={idx}
        className="mx-0.5 inline-block rounded bg-amber-100 px-1 py-0.5 font-extrabold text-amber-950 dark:bg-amber-900/60 dark:text-amber-200"
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export function InternalCommentsSidebar({
  comments,
  role,
  darkMode,
  busy,
  onClose,
  onPostComment,
}: Props) {
  const perms = ORDER_DETAIL_ROLE_PERMISSIONS[role];
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<Order360InternalComment | null>(null);
  const [showMentions, setShowMentions] = useState(false);

  const mentionQuery = useMemo(() => {
    const match = body.match(/@([\u0600-\u06FFa-zA-Z0-9_]*)$/);
    return match ? match[1] ?? "" : null;
  }, [body]);

  const filteredMentions = useMemo(() => {
    if (mentionQuery === null && !showMentions) return [];
    const q = (mentionQuery ?? "").toLowerCase();
    return MENTION_STAFF_LIST.filter(
      (m) =>
        m.handle.toLowerCase().includes(q) || m.labelAr.toLowerCase().includes(q)
    );
  }, [mentionQuery, showMentions]);

  // STRICT SECURITY GUARD: External roles (distributor / customer) NEVER see internal comments!
  if (!perms.canViewInternalComments) return null;

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";

  const insertMention = (handle: string) => {
    if (mentionQuery !== null) {
      setBody((prev) => prev.replace(/@[\u0600-\u06FFa-zA-Z0-9_]*$/, `${handle} `));
    } else {
      setBody((prev) => `${prev}${prev.endsWith(" ") || !prev ? "" : " "}${handle} `);
    }
    setShowMentions(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || busy) return;
    await onPostComment(body.trim(), replyTo?.id ?? null);
    setBody("");
    setReplyTo(null);
    setShowMentions(false);
  };

  return (
    <aside
      data-testid="internal-comments-panel"
      className={`flex flex-col rounded-3xl border shadow-sm ${cardCls}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3.5 dark:border-stone-800">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-black">
            <Lock className="h-3.5 w-3.5 text-[#B87A3D]" />
            <span>تعليقات الفريق الداخلية ({comments.length})</span>
          </div>
          <p className="text-[10.5px] font-semibold text-amber-800 dark:text-amber-300">
            مرئية لموظفي مصنع سنديان فقط — مخفية بالكامل عن الموزع والعميل
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق لوحة التعليقات"
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Comments Thread */}
      <div className="max-h-[440px] space-y-2.5 overflow-y-auto p-4 text-xs">
        {comments.length === 0 ? (
          <div className={`rounded-2xl border p-4 text-center text-stone-500 ${softBox}`}>
            لا توجد تعليقات داخلية على هذا الطلب بعد.
          </div>
        ) : (
          comments.map((c) => (
            <div
              key={c.id}
              data-testid={`internal-comment-${c.id}`}
              className={`rounded-2xl border p-3 ${softBox}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-extrabold">{c.authorName}</span>
                  <span className="mr-1.5 rounded bg-stone-200/80 px-1.5 py-0.5 text-[10px] font-bold text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                    {c.authorRoleAr}
                  </span>
                </div>
                <span className="text-[10px] text-stone-500">
                  {formatRiyadhDateTime(c.createdAt)}
                </span>
              </div>
              {c.replyToId && (
                <div className="mt-1 text-[10px] font-semibold text-[#0E6B4E]">
                  رداً على تعليق سابق
                </div>
              )}
              <p className="mt-1.5 leading-relaxed">{renderWithMentions(c.bodyAr)}</p>
              {perms.canPostInternalComment && (
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setReplyTo(c)}
                    className="inline-flex items-center gap-1 text-[10.5px] font-bold text-stone-500 hover:text-[#0E6B4E]"
                  >
                    <Reply className="h-3 w-3" />
                    <span>رد</span>
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Composer with live @ autocomplete */}
      {perms.canPostInternalComment && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="relative border-t border-stone-200 p-3.5 dark:border-stone-800"
        >
          {replyTo && (
            <div className="mb-2 flex items-center justify-between rounded-xl bg-emerald-50 px-2.5 py-1.5 text-[10.5px] font-bold text-emerald-900">
              <span>الرد على {replyTo.authorName}</span>
              <button type="button" onClick={() => setReplyTo(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {filteredMentions.length > 0 && (
            <div
              data-testid="mention-autocomplete-dropdown"
              className={`mb-2 rounded-2xl border p-1.5 shadow-lg ${cardCls}`}
            >
              <div className="px-2 py-1 text-[10px] font-bold text-stone-500">
                اختر عضواً للإشارة إليه (@):
              </div>
              {filteredMentions.map((m) => (
                <button
                  key={m.handle}
                  type="button"
                  data-testid={`mention-option-${m.handle}`}
                  onClick={() => insertMention(m.handle)}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-right text-xs font-bold hover:bg-amber-50 dark:hover:bg-stone-800"
                >
                  <span className="text-[#0E6B4E]">{m.handle}</span>
                  <span className="text-[10.5px] text-stone-500">{m.labelAr}</span>
                </button>
              ))}
            </div>
          )}

          <textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            data-testid="internal-comment-textarea"
            placeholder="اكتب ملاحظة داخلية للفريق... استخدم @ للإشارة مثل @مدير_الإنتاج"
            className={`w-full rounded-xl border p-2.5 text-xs outline-none focus:border-[#0E6B4E] ${
              darkMode
                ? "border-stone-700 bg-stone-900 text-stone-100"
                : "border-[#D8CEC0] bg-[#FAF8F5] text-[#171412]"
            }`}
          />

          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              data-testid="trigger-mention-btn"
              onClick={() => setShowMentions((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-bold hover:border-[#B87A3D] dark:border-stone-700"
            >
              <AtSign className="h-3.5 w-3.5 text-[#B87A3D]" />
              <span>إشارة @</span>
            </button>

            <button
              type="submit"
              data-testid="submit-internal-comment-btn"
              disabled={!body.trim() || busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-[#0a553d] disabled:opacity-50"
            >
              {busy ? (
                <MessageSquarePlus className="h-3.5 w-3.5 animate-pulse" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>إرسال التعليق</span>
            </button>
          </div>
        </form>
      )}
    </aside>
  );
}
