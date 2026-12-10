"use client";

import { useEffect, useRef, useState } from "react";
import { createGroupAction, updateGroupAction } from "@/app/actions/groups";
import { FormError, FormOk } from "@/components/form-status";
import { GroupIcon } from "@/components/group-icon";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/hooks/use-form-action";

const MAX_PHOTO_MB = 5;

/** Formulário de criar ou editar grupo: foto (opcional, docs/adr/032), nome e descrição. */
export function GroupForm({ group }: { group?: { id: string; name: string; description: string; photo: string | null } }) {
  const action = group ? updateGroupAction.bind(null, group.id) : createGroupAction;
  const { state, pending, formProps } = useFormAction(action);
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(group?.name ?? "");
  const [preview, setPreview] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const [photoError, setPhotoError] = useState<string>();

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  // Depois de salvar, a foto nova vem do servidor: o arquivo escolhido sai do campo.
  useEffect(() => {
    if (state?.ok && fileRef.current) {
      fileRef.current.value = "";
      setPreview(null);
      setRemoved(false);
    }
  }, [state]);

  function choose(file: File | undefined) {
    setPhotoError(undefined);
    if (!file) return;
    if (file.size > MAX_PHOTO_MB * 1024 * 1024) {
      setPhotoError(`A foto pode ter até ${MAX_PHOTO_MB} MB.`);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setPreview(URL.createObjectURL(file));
    setRemoved(false);
  }

  function clear() {
    if (fileRef.current) fileRef.current.value = "";
    setPreview(null);
    setRemoved(true);
  }

  const shownPhoto = preview ? null : removed ? null : (group?.photo ?? null);
  const hasPhoto = !!preview || !!shownPhoto;
  return (
    <form {...formProps} className="space-y-4">
      <div className="flex items-center gap-4">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Prévia da foto do grupo" className="h-16 w-16 shrink-0 rounded-2xl object-cover" />
        ) : (
          <GroupIcon id={group?.id ?? "novo"} name={name || "?"} photo={shownPhoto} size="lg" />
        )}
        <div className="flex flex-wrap gap-2">
          <label className="btn-secondary btn-sm cursor-pointer">
            {hasPhoto ? "Trocar foto" : "Escolher foto"}
            <input
              ref={fileRef}
              type="file"
              name="photo"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-label="Foto do grupo"
              onChange={(e) => choose(e.target.files?.[0])}
            />
          </label>
          {hasPhoto && (
            <button type="button" className="btn-ghost btn-sm" onClick={clear}>
              Remover foto
            </button>
          )}
        </div>
        {removed && <input type="hidden" name="removePhoto" value="1" />}
      </div>
      <p className="-mt-2 text-xs text-muted">Opcional. JPEG, PNG ou WebP até {MAX_PHOTO_MB} MB; a foto é cortada em quadrado.</p>
      <FormError message={photoError} />
      <div>
        <label className="label" htmlFor="group-name">Nome do grupo</label>
        <input
          id="group-name"
          name="name"
          className="input"
          maxLength={50}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex.: Amigos da faculdade"
          required
        />
      </div>
      <div>
        <label className="label" htmlFor="group-description">Descrição <span className="font-normal text-muted">(opcional)</span></label>
        <textarea
          id="group-description"
          name="description"
          className="input min-h-20 py-2"
          maxLength={300}
          defaultValue={group?.description}
          placeholder="Do que é o grupo?"
        />
      </div>
      <FormError message={state?.error} />
      <FormOk message={state?.message} />
      <SubmitButton pending={pending} className="btn-primary w-full" pendingText="Salvando…">
        {group ? "Salvar" : "Criar grupo"}
      </SubmitButton>
    </form>
  );
}
