import { useState, useCallback, useRef, useEffect } from 'react';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { getAccessibleDataQuery } from '@/lib/dataAccessUtils';

const PAGE_SIZE = 500;

const getPeriodDates = (month, year) => {
  const y = Number(year);
  const m = Number(month);

  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 0 || m > 11) {
    throw new Error('Período inválido.');
  }

  const startDate = `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const endDate = `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  return { startDate, endDate };
};

export const useOptimizedServiceData = ({ month, year }) => {
  const {
    user,
    isAdmin,
    activeOrganization,
    organizationLoading
  } = useAuth();

  const requestRef = useRef(0);
  const mountedRef = useRef(true);

  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      requestRef.current += 1;
    };
  }, []);

  const fetchForPeriod = useCallback(async (selectedMonth, selectedYear) => {
    if (!user?.id) {
      throw new Error('Sessão inválida. Entre novamente.');
    }

    if (organizationLoading) {
      throw new Error('Aguarde o carregamento da organização.');
    }

    if (!activeOrganization?.id) {
      throw new Error('Selecione a organização LM Impressões.');
    }

    const { startDate, endDate } = getPeriodDates(
      selectedMonth,
      selectedYear
    );

    const rows = [];
    let from = 0;

    while (true) {
      const { data: page, error: fetchError } =
        await getAccessibleDataQuery(
          user.id,
          isAdmin,
          'lm_lanc_servicos',
          `
            id,
            data,
            valor,
            forma_pagamento,
            status_financeiro,
            servico_id,
            cliente_id,
            cliente,
            folhas_gastas,
            lm_servicos!inner(id, servico),
            lm_clientes(id, nome)
          `,
          activeOrganization.id
        )
          .gte('data', startDate)
          .lte('data', endDate)
          .order('data', { ascending: false })
          .order('id', { ascending: false })
          .range(from, from + PAGE_SIZE - 1);

      if (fetchError) throw fetchError;

      const currentPage = page || [];
      rows.push(...currentPage);

      if (currentPage.length < PAGE_SIZE) break;

      from += PAGE_SIZE;
    }

    return rows;
  }, [
    user?.id,
    isAdmin,
    activeOrganization?.id,
    organizationLoading
  ]);

  const loadInitial = useCallback(async () => {
    const requestId = ++requestRef.current;

    if (!user?.id || organizationLoading) return;

    if (!activeOrganization?.id) {
      setData([]);
      setError('Selecione a organização LM Impressões.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const rows = await fetchForPeriod(month, year);

      if (!mountedRef.current || requestId !== requestRef.current) return;

      setData(rows);
    } catch (err) {
      console.error('Erro ao carregar serviços:', err);

      if (mountedRef.current && requestId === requestRef.current) {
        setData([]);
        setError(err.message || 'Erro ao carregar serviços.');
      }
    } finally {
      if (mountedRef.current && requestId === requestRef.current) {
        setLoading(false);
      }
    }
  }, [
    user?.id,
    organizationLoading,
    activeOrganization?.id,
    month,
    year,
    fetchForPeriod
  ]);

  const refresh = useCallback(() => loadInitial(), [loadInitial]);

  useEffect(() => {
    loadInitial();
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


