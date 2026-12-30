import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from '@/lib/customSupabaseClient';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { getAccessibleDataQuery } from '@/lib/dataAccessUtils';

export const useServiceCache = () => {
  const {
    user,
    isAdmin,
    activeOrganization,
    organizationLoading
  } = useAuth();

  const organizationId = activeOrganization?.id || null;

  const [servicos, setServicos] = useState([]);
  const [clientes, setClientes] = useState([]);
  const [tiposFolha, setTiposFolha] = useState([]);

  const [loadingServicos, setLoadingServicos] = useState(true);
  const [loadingClientes, setLoadingClientes] = useState(true);
  const [loadingTiposFolha, setLoadingTiposFolha] = useState(true);

  const [errorServicos, setErrorServicos] = useState(null);
  const [errorClientes, setErrorClientes] = useState(null);
  const [errorTiposFolha, setErrorTiposFolha] = useState(null);

  const servicosRequest = useRef(0);
  const clientesRequest = useRef(0);
  const tiposRequest = useRef(0);

  const fetchServicos = useCallback(async () => {
    const requestId = ++servicosRequest.current;

    if (organizationLoading) return;

    if (!user?.id || !organizationId) {
      setServicos([]);
      setLoadingServicos(false);
      setErrorServicos(null);
      return;
    }

    setLoadingServicos(true);
    setErrorServicos(null);

    try {
      const { data, error } = await getAccessibleDataQuery(
        user.id,
        isAdmin,
        'lm_servicos',
        'id, servico, valor, usa_folha',
        organizationId
      ).order('servico', { ascending: true });

      if (error) throw error;
      if (requestId !== servicosRequest.current) return;

      setServicos(data || []);
    } catch (error) {
      if (requestId !== servicosRequest.current) return;

      console.error('Error fetching services:', error);
      setServicos([]);
      setErrorServicos(error.message);
    } finally {
      if (requestId === servicosRequest.current) {
        setLoadingServicos(false);
      }
    }
  }, [user?.id, isAdmin, organizationId, organizationLoading]);

  const fetchClientes = useCallback(async () => {
    const requestId = ++clientesRequest.current;

    if (organizationLoading) return;

    if (!user?.id || !organizationId) {
      setClientes([]);
      setLoadingClientes(false);
      setErrorClientes(null);
      return;
    }

    setLoadingClientes(true);
    setErrorClientes(null);

    try {
      const { data, error } = await getAccessibleDataQuery(
        user.id,
        isAdmin,
        'lm_clientes',
        'id, nome',
        organizationId
      ).order('nome', { ascending: true });

      if (error) throw error;
      if (requestId !== clientesRequest.current) return;

      setClientes(data || []);
    } catch (error) {
      if (requestId !== clientesRequest.current) return;

      console.error('Error fetching clients:', error);
      setClientes([]);
      setErrorClientes(error.message);
    } finally {
      if (requestId === clientesRequest.current) {
        setLoadingClientes(false);
      }
    }
  }, [user?.id, isAdmin, organizationId, organizationLoading]);

  const fetchTiposFolha = useCallback(async () => {
    const requestId = ++tiposRequest.current;

    if (organizationLoading) return;

    if (!user?.id || !organizationId) {
      setTiposFolha([]);
      setLoadingTiposFolha(false);
      setErrorTiposFolha(null);
      return;
    }

    setLoadingTiposFolha(true);
    setErrorTiposFolha(null);

    try {
      const { data, error } = await getAccessibleDataQuery(
        user.id,
        isAdmin,
        'lm_tipos_folha',
        'id, tipo_folha',
        organizationId
      ).order('tipo_folha', { ascending: true });

      if (error) throw error;
      if (requestId !== tiposRequest.current) return;

      setTiposFolha(data || []);
    } catch (error) {
      if (requestId !== tiposRequest.current) return;

      console.error('Error fetching folha types:', error);
      setTiposFolha([]);
      setErrorTiposFolha(error.message);
    } finally {
      if (requestId === tiposRequest.current) {
        setLoadingTiposFolha(false);
      }
    }
  }, [user?.id, isAdmin, organizationId, organizationLoading]);

  useEffect(() => {
    if (organizationLoading) return;

    if (!user?.id || !organizationId) {
      servicosRequest.current++;
      clientesRequest.current++;
      tiposRequest.current++;

      setServicos([]);
      setClientes([]);
      setTiposFolha([]);

      setLoadingServicos(false);
      setLoadingClientes(false);
      setLoadingTiposFolha(false);

      setErrorServicos(null);
      setErrorClientes(null);
      setErrorTiposFolha(null);

      return;
    }

    fetchServicos();
    fetchClientes();
    fetchTiposFolha();
  }, [
    user?.id,
    organizationId,
    organizationLoading,
    fetchServicos,
    fetchClientes,
    fetchTiposFolha
  ]);

  const cachedServicos = useMemo(() => servicos, [servicos]);
  const cachedClientes = useMemo(() => clientes, [clientes]);
  const cachedTiposFolha = useMemo(() => tiposFolha, [tiposFolha]);

  const refreshAll = useCallback(() => {
    if (organizationLoading || !organizationId) return;

    fetchServicos();
    fetchClientes();
    fetchTiposFolha();
  }, [
    organizationLoading,
    organizationId,
    fetchServicos,
    fetchClientes,
    fetchTiposFolha
  ]);

  const isLoading =
    organizationLoading ||
    loadingServicos ||
    loadingClientes ||
    loadingTiposFolha;

  const hasError =
    errorServicos ||
    errorClientes ||
    errorTiposFolha;

  return {
    servicos: cachedServicos,
    clientes: cachedClientes,
    tiposFolha: cachedTiposFolha,

    loadingServicos,
    loadingClientes,
    loadingTiposFolha,
    isLoading,

    errorServicos,
    errorClientes,
    errorTiposFolha,
    hasError,

    refreshServicos: fetchServicos,
    refreshClientes: fetchClientes,
    refreshTiposFolha: fetchTiposFolha,
    refreshAll
  };
};
