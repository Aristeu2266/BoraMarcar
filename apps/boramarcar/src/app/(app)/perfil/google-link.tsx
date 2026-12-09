"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/form-status";
import { GoogleButton, postGoogleToken } from "@/components/google-button";

/** "Ligar conta Google": depois disso a pessoa entra pelos dois caminhos (docs/adr/024). */
export function GoogleLink({ clientId }: { clientId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string>();

  async function onCredential(idToken: string) {
    setError(undefined);
    const result = await postGoogleToken("/eu/google", { idToken });
    if (result.error) setError(result.error);
    else router.refresh();
  }

  return (
    <div className="space-y-3">
      <GoogleButton clientId={clientId} text="continue_with" onCredential={onCredential} />
      <FormError message={error} />
    </div>
  );
}
