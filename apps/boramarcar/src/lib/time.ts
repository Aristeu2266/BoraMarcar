/**
 * Tudo no BoraMarcar acontece em America/Sao_Paulo (docs/adr/012).
 * Datas de calendário circulam como "YYYY-MM-DD" e horários como "HH:MM":
 * strings com zero à esquerda, que se comparam corretamente em ordem lexical.
 */
export const APP_TIME_ZONE = "America/Sao_Paulo";

const partsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export interface LocalNow {
  /** "YYYY-MM-DD" em São Paulo */
  date: string;
  /** "HH:MM" em São Paulo */
  time: string;
}

export function localNow(now: Date = new Date()): LocalNow {
  const parts = Object.fromEntries(partsFormatter.formatToParts(now).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** Postgres devolve TIME como "HH:MM:SS"; o app trabalha com "HH:MM". */
export function toHHMM(time: string): string {
  return time.slice(0, 5);
}

/** Um rolê começou (e virou "passado") quando data + horário de chegada já passaram em São Paulo. */
export function hasStarted(date: string, arrivalTime: string, now: Date = new Date()): boolean {
  const local = localNow(now);
  if (date !== local.date) return date < local.date;
  return toHHMM(arrivalTime) <= local.time;
}

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** Soma dias a uma data "YYYY-MM-DD" sem passar por fuso. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** "YYYY-MM" do mês, e a grade de semanas (domingo a sábado) que o calendário desenha. */
export function monthGrid(month: string): string[][] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const start = addDays(first.toISOString().slice(0, 10), -first.getUTCDay());
  const weeks: string[][] = [];
  let cursor = start;
  do {
    const week: string[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(cursor);
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
  } while (cursor.slice(0, 7) === month);
  return weeks;
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return dt.toISOString().slice(0, 7);
}

export function isValidMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

const weekdayFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });
const longFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

function utcDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function capitalizeFirst(text: string): string {
  return text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
}

/** "Sábado, 6 de dezembro" */
export function formatLongDate(date: string): string {
  return capitalizeFirst(longFmt.format(utcDate(date)));
}

/** "sáb. 06/12" */
export function formatShortDate(date: string): string {
  const [, m, d] = date.split("-");
  return `${weekdayFmt.format(utcDate(date))} ${d}/${m}`;
}

/** "Dezembro de 2026" */
export function formatMonth(month: string): string {
  return capitalizeFirst(monthFmt.format(utcDate(`${month}-01`)));
}

/** "19h" ou "19h30" */
export function formatTime(time: string): string {
  const [h, m] = toHHMM(time).split(":");
  return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`;
}

const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: APP_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** Instante real (timestamptz) mostrado no fuso do app: "04/12, 21:05" */
export function formatInstant(value: Date): string {
  return dateTimeFmt.format(value);
}

/**
 * Tempo que falta, em palavras, arredondado para a unidade mais próxima: "7 dias", "5 horas", "30 minutos".
 * Arredondar para cima em cada etapa (minutos, depois horas, depois dias) somava um dia inteiro quando o
 * relógio do aparelho estava alguns segundos atrás do servidor: 7 dias e 1 minuto viravam "8 dias".
 */
export function formatRemaining(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
  const hours = Math.round(ms / 3_600_000);
  if (hours < 24) return `${hours} ${hours === 1 ? "hora" : "horas"}`;
  const days = Math.round(ms / 86_400_000);
  return `${days} ${days === 1 ? "dia" : "dias"}`;
}

/** Contagem regressiva curta: "6d 23h 59min", "4h 05min" ou "12:09" (menos de uma hora). */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (days > 0) return `${days}d ${hours}h ${pad(minutes)}min`;
  if (hours > 0) return `${hours}h ${pad(minutes)}min`;
  return `${pad(minutes)}:${pad(seconds)}`;
}

/** Há quanto tempo, curto: "agora", "há 5 min", "há 3 h", "há 2 dias". */
export function formatAgo(from: Date, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - from.getTime()) / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return `há ${days} ${days === 1 ? "dia" : "dias"}`;
}
