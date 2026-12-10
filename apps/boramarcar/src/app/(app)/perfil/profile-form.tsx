"use client";

import { useState } from "react";
import { updateProfileAction } from "@/app/actions/profile";
import { Avatar } from "@/components/avatar";
import { FormError, FormOk } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { useFormAction } from "@/hooks/use-form-action";
import { AVATAR_COLORS } from "@/lib/avatar";

export function ProfileForm({ displayName, avatarColor }: { displayName: string; avatarColor: string }) {
  const { state, pending, formProps } = useFormAction(updateProfileAction);
  const [name, setName] = useState(displayName);
  const [color, setColor] = useState(avatarColor);
  return (
    <form {...formProps} className="space-y-4">
      <div className="flex justify-center py-2">
        <Avatar name={name || "?"} color={color} size="lg" />
      </div>
      <div>
        <label className="label" htmlFor="displayName">Nome</label>
        <input id="displayName" name="displayName" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
      </div>
      <fieldset>
        <legend className="label">Cor do avatar</legend>
        <input type="hidden" name="avatarColor" value={color} />
        <div className="grid max-w-sm grid-cols-6 gap-2">
          {AVATAR_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Cor ${c}`}
              aria-pressed={color === c}
              className={`aspect-square rounded-full transition ${color === c ? "ring-2 ring-text ring-offset-2 ring-offset-surface" : "hover:scale-105"}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </fieldset>
      <FormError message={state?.error} />
      <FormOk message={state?.message} />
      <SubmitButton pending={pending} className="btn-primary w-full">Salvar perfil</SubmitButton>
    </form>
  );
}
