import { useState, useCallback, useEffect } from 'react';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { getAccessibleDataQuery } from '@/lib/dataAccessUtils';

const PAGE_SIZE = 500;

const getPeriod = (month, year) => {
  const y = Number(year);
  const m = Number(month);

  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 0 || m > 11) {
    throw new Error('Período inválido.');
  }

  const start = `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const end = `${y}-${String(m + 1).padStart(2, '0')}-${String(last).padStart(2, '0')}`;

  return { start, end };
};

export const useOptimizedServiceData = ({ month, year }) => {
  const {
    user,
    isAdmin,
    activeOrganization,
    organizationLoading
  } = useAuth();

  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchForPeriod = useCallback(async (selectedMonth, selectedYear) => {
    if (!user?.id) throw new Error('Sessão não encontrada.');
    if (organizationLoading) throw new Error('Organização ainda carregando.');
    if (!activeOrganization?.id) throw new Error('Selecione uma organização.');

    const { start, end } = getPeriod(selectedMonth, selectedYear);
    const rows = [];
    let from = 0;

    while (true) {
      const { data: page, error: queryError } =
        await getAccessibleDataQuery(
          user.id,
          isAdmin,
          'lm_lanc_servicos',
          `id,data,valor,forma_pagamento,status_financeiro,servico_id,cliente_id,cliente,folhas_gastas,lm_servicos!inner(id,servico),lm_clientes(id,nome)`,
          activeOrganization.id
        )
          .gte('data', start)
          .lte('data', end)
          .order('data', { ascending: false })
          .order('id', { ascending: false })
          .range(from, from + PAGE_SIZE - 1);

      if (queryError) throw queryError;

      const pageRows = page || [];
      rows.push(...pageRows);

      if (pageRows.length < PAGE_SIZE) break;

      from += PAGE_SIZE;
    }

    return rows;
  }, [
    user?.id,
    isAdmin,
    activeOrganization?.id,
    organizationLoading
  ]);

  const loadInitial = useCallback(async (isActive = () => true) => {
    if (!user?.id) {
      setData([]);
      setError('Sessão não encontrada.');
      setLoading(false);
      return;
    }

    if (organizationLoading) {
      setLoading(true);
      return;
    }

    if (!activeOrganization?.id) {
      setData([]);
      setError('Selecione uma organização para continuar.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const rows = await fetchForPeriod(month, year);

      if (isActive()) setData(rows);
    } catch (err) {
      console.error('[Serviços] Falha ao carregar:', err);

      if (isActive()) {
        setData([]);
        setError(err.message || 'Erro ao carregar serviços.');
      }
    } finally {
      if (isActive()) setLoading(false);
    }
  }, [
    user?.id,
    organizationLoading,
    activeOrganization?.id,
    month,
    year,
    fetchForPeriod
  ]);

  const refresh = useCallback(async () => {
    await loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    let active = true;

    loadInitial(() => active);

    return () => {
      active = false;
    };
  }, [loadInitial]);

  return {
    data,
    loading,
    error,
    refresh,
    fetchForPeriod,
    hasMore: false,
    isEmpty: !loading && data.length === 0
  };
};
