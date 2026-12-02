import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { addMonths } from '../shared/billing-cycle';
import { VISIBLE_FROM } from '../shared/config';
import { formatBRL } from '../shared/money';

/**
 * Carrega antes o mês anterior e o seguinte da tela, para a troca de mês ser na hora.
 * key/url recebem o mês ("2027-02") e devem ser os mesmos da consulta da tela.
 */
export function usePrefetchMonths(month: string | undefined, key: (m: string) => unknown[], url: (m: string) => string) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!month) return;
    const t = setTimeout(() => {
      for (const m of [addMonths(month, 1), addMonths(month, -1)]) {
        if (m < VISIBLE_FROM) continue;
        void qc.prefetchQuery({ queryKey: key(m), queryFn: () => getJson(url(m)) });
      }
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);
}

export async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const brl = formatBRL;

/** "atualizado há 12 min" */
export function updatedAgo(iso: string | null): string {
  if (!iso) return 'ainda não atualizado';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return 'atualizado agora';
  if (min < 60) return `atualizado há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `atualizado há ${h} h`;
  return `atualizado em ${new Date(iso).toLocaleDateString('pt-BR')}`;
}

/** Preferência só deste aparelho (ex.: cartão fixado no contador). Pode falhar em aba privada. */
export const local = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      /* sem armazenamento: só não lembra */
    }
  },
};
