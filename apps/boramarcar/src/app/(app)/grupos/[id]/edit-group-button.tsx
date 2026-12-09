"use client";

import { useState } from "react";
import { GroupForm } from "@/components/group-form";
import { Modal } from "@/components/modal";

export function EditGroupButton({ group }: { group: { id: string; name: string; description: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-secondary btn-sm shrink-0" onClick={() => setOpen(true)}>
        Editar
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Editar grupo">
        <GroupForm group={group} />
      </Modal>
    </>
  );
}
