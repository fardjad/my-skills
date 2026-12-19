import {
  Check,
  CheckCircle2,
  MapPin,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { type Comment, PHASE_CATALOG } from "../../../../model/index.ts";
import { deleteComment, updateComment } from "../api.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";

interface CommentItemProps {
  readonly comment: Comment;
  readonly showPhase?: boolean;
  readonly active?: boolean;
  readonly onHover?: (id: string | null) => void;
  readonly onLocate?: (comment: Comment) => void;
}

export function CommentItem({
  comment,
  showPhase = true,
  active = false,
  onHover,
  onLocate,
}: CommentItemProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const saveEdit = async () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await updateComment(comment.id, { body: trimmed });
      setEditing(false);
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (status: Comment["status"]) => {
    setBusy(true);
    try {
      await updateComment(comment.id, { status });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await deleteComment(comment.id);
    } finally {
      setBusy(false);
    }
  };

  const targetSummary =
    comment.target.kind === "text-selection"
      ? (comment.target.textSelection?.pageSlug
          ? `doc: ${comment.target.textSelection.pageSlug}${comment.target.textSelection.heading ? ` › ${comment.target.textSelection.heading}` : ""}`
          : (comment.target.selector ?? comment.target.label ?? comment.target.id))
      : (comment.target.label ?? comment.target.selector ?? comment.target.id);
  const excerpt =
    comment.target.textSelection?.quote ??
    comment.context?.targetExcerpt ??
    comment.target.region?.textExcerpt;

  return (
    <li
      id={`comment-card-${comment.id}`}
      onMouseEnter={() => onHover?.(comment.id)}
      onMouseLeave={() => onHover?.(null)}
      style={
        active
          ? {
              borderColor: "var(--accent-bg)",
              backgroundColor: "var(--accent-subtle)",
            }
          : undefined
      }
      className={`border p-2.5 text-xs transition ${active ? "border-2" : "at-subtle"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div
          className={`min-w-0 flex-1 ${onLocate ? "cursor-pointer" : ""}`}
          onClick={() => onLocate?.(comment)}
          title={onLocate ? "Click to jump to where this comment applies" : undefined}
        >
          <div className="at-text-muted flex flex-wrap items-center gap-1.5 text-[10px]">
            {showPhase && (
              <span className="at-surface border px-1 py-0.2 font-semibold uppercase">
                {PHASE_CATALOG[comment.phase].shortLabel}
              </span>
            )}
            <span className="at-surface border px-1 py-0.2 font-mono">
              {comment.target.kind}
            </span>
            <span
              className="border px-1 py-0.2 font-semibold uppercase"
              style={
                comment.status === "resolved"
                  ? {
                      backgroundColor: "var(--positive-subtle)",
                      color: "var(--positive-text)",
                    }
                  : comment.status === "queued"
                    ? {
                        backgroundColor: "var(--warn-subtle)",
                        color: "var(--warn-text)",
                      }
                    : {
                        backgroundColor: "var(--accent-subtle)",
                        color: "var(--accent-text)",
                      }
              }
            >
              {comment.status}
            </span>
            {comment.context?.uiFrozen && (
              <span className="font-mono text-[10px]">[frozen]</span>
            )}
            {comment.signalId && (
              <span className="font-mono text-[10px]">{comment.signalId}</span>
            )}
          </div>
          <div className="at-text-support mt-1 truncate font-mono text-[10px] hover:underline">
            {targetSummary}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {onLocate && (
            <button
              type="button"
              onClick={() => onLocate(comment)}
              title="Jump to target & highlight on page"
              className="at-text-muted p-1 hover:opacity-70"
              aria-label="Locate comment target"
            >
              <MapPin className="h-3 w-3" />
            </button>
          )}
          {!editing && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setDraft(comment.body);
                setEditing(true);
              }}
              title="Edit comment"
              className="at-text-muted p-1 hover:opacity-70 disabled:opacity-40"
              aria-label="Edit comment"
            >
              <Pencil className="h-3 w-3" />
            </button>
          )}
          {comment.status === "resolved" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void setStatus("queued")}
              title="Re-queue comment for agent"
              className="at-text-muted p-1 hover:opacity-70 disabled:opacity-40"
              aria-label="Re-queue comment"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void setStatus("resolved")}
              title="Mark resolved"
              className="at-text-muted p-1 hover:opacity-70 disabled:opacity-40"
              aria-label="Mark resolved"
            >
              <CheckCircle2 className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmDeleteOpen(true)}
            title="Delete comment"
            className="at-text-muted p-1 hover:opacity-70 disabled:opacity-40"
            aria-label="Delete comment"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {excerpt && (
        <p
          onClick={() => onLocate?.(comment)}
          className={`at-surface at-text-muted mt-1.5 line-clamp-2 border-l-2 px-1.5 py-1 text-[10px] italic ${
            onLocate ? "cursor-pointer hover:opacity-80" : ""
          }`}
          style={{ borderLeftColor: "var(--warn-border)" }}
        >
          “{excerpt}”
        </p>
      )}

      {editing ? (
        <div className="mt-2 space-y-1.5">
          <textarea
            rows={2}
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="at-input w-full p-1.5 text-xs"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditing(false)}
              className="at-btn-secondary inline-flex items-center gap-1 px-2 py-0.5 text-[11px]"
            >
              <X className="h-3 w-3" />
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !draft.trim()}
              onClick={() => void saveEdit()}
              className="at-btn-primary inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold"
            >
              <Check className="h-3 w-3" />
              Save
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-1.5 break-words whitespace-pre-wrap">{comment.body}</p>
      )}

      {comment.resolutionNote && (
        <p
          className="mt-1.5 border px-1.5 py-1 text-[10px]"
          style={{
            backgroundColor: "var(--positive-subtle)",
            color: "var(--positive-text)",
          }}
        >
          Resolved: {comment.resolutionNote}
        </p>
      )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete comment?"
        description="This removes the comment from this initiative's queue/history."
        confirmLabel="Delete Comment"
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          void remove();
        }}
      />
    </li>
  );
}
