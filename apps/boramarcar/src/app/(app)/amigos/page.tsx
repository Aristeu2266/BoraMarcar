import type { Metadata } from "next";
import { getDb } from "@/db";
import { listFriends, pendingFriendRequests } from "@/domain/friends";
import { LiveRefresh } from "@/components/live-refresh";
import { requireMember } from "@/lib/auth/current";
import { FriendsList, FriendSearch, RequestsList } from "./friends-ui";

export const metadata: Metadata = { title: "Amigos" };

/** Amigos (docs/adr/030): busca e pedidos à esquerda, lista de amigos à direita na tela grande. */
export default async function FriendsPage() {
  const user = await requireMember();
  const db = getDb();
  const [friends, requests] = await Promise.all([listFriends(db, user.id), pendingFriendRequests(db, user.id)]);
  const plain = (list: typeof requests.received) => list.map((r) => ({ requestId: r.requestId, person: r.person }));
  return (
    <div className="space-y-5">
      <LiveRefresh />
      <div>
        <h1 className="text-2xl font-black tracking-tight">Amigos</h1>
        <p className="text-sm text-muted">Amigos aparecem primeiro quando você convida alguém para um grupo.</p>
      </div>
      <div className="space-y-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        <div className="space-y-5">
          <section className="card space-y-3" aria-labelledby="buscar">
            <h2 id="buscar" className="font-bold">Adicionar amigo</h2>
            <FriendSearch />
          </section>
          {(requests.received.length > 0 || requests.sent.length > 0) && (
            <section className="card space-y-3" aria-labelledby="pedidos">
              <h2 id="pedidos" className="font-bold">Pedidos</h2>
              <RequestsList received={plain(requests.received)} sent={plain(requests.sent)} />
            </section>
          )}
        </div>
        <section className="card space-y-3" aria-labelledby="lista-amigos">
          <h2 id="lista-amigos" className="font-bold">
            Seus amigos <span className="font-normal text-muted">({friends.length})</span>
          </h2>
          <FriendsList friends={friends} />
        </section>
      </div>
    </div>
  );
}
