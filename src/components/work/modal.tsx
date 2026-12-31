"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../icon";

/** A page that opens over the screen. Mount it to open; `onClose` runs after focus has returned. */
export function Modal({ label, onClose, mayClose = () => true, small, children }: {
  label: string; onClose: () => void; mayClose?: () => boolean; /** A popup as high as what is in it. */ small?: boolean; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const close = () => mayClose() && dialog.current?.close();

  return (
    <dialog
      ref={dialog}
      aria-label={label}
      className={small ? "modal modal-small" : expanded ? "modal modal-expanded" : "modal"}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => event.target === dialog.current && close()}
    >
      <div className="modal-bar">
        <span><Icon name="page" size={14} /> {label}</span>
        {small ? null : <button type="button" className="text-button" aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Shrink page" : "Expand page"}</button>}
        <button type="button" className="icon-button" aria-label="Close" onClick={close}><Icon name="close" size={14} /></button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
