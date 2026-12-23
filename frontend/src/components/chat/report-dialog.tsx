"use client";

import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { textareaClass } from "@/components/host/form-steps";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/dictionary-provider";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { CHAT_LIMITS } from "@/lib/chat";

/** TZ 13 "Shikoyat qilish": xabar admin navbatiga tushadi (`/admin/message-reports`), butun chat emas. */
export function ReportDialog({ messageId, onClose }: { messageId: string | null; onClose: () => void }) {
  return (
    <Dialog open={messageId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {messageId && <ReportForm key={messageId} messageId={messageId} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ReportForm({ messageId, onClose }: { messageId: string; onClose: () => void }) {
  const { dict } = useI18n();
  const errorMessage = useErrorMessage();
  const id = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const report = useMutation({
    mutationFn: (text: string) => request<void>(backendUrl(`/messages/${messageId}/report`), { method: "POST", json: { reason: text } }),
    onSuccess: () => {
      toast.success(dict.chat.reportSent);
      onClose();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const submit = () => {
    const text = reason.trim();
    if (text.length < CHAT_LIMITS.reportMin) return setError(dict.chat.reportShort);
    if (text.length > CHAT_LIMITS.reportMax) return setError(dict.chat.reportLong);
    setError(null);
    report.mutate(text);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{dict.chat.reportTitle}</DialogTitle>
        <DialogDescription>{dict.chat.reportText}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>{dict.chat.reportReason}</Label>
        <textarea
          id={id}
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={error ? true : undefined}
          className={textareaClass}
        />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>{dict.chat.cancel}</Button>
        <Button variant="destructive" disabled={report.isPending} onClick={submit}>{dict.chat.report}</Button>
      </DialogFooter>
    </>
  );
}
