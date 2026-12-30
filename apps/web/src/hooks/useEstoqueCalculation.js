import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/lib/customSupabaseClient';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { getAccessibleDataQuery } from '@/lib/dataAccessUtils';

const PAGE_SIZE = 500;

const norm = value =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();

const dateKey = value => String(value || '').slice(0, 10);

async function fetchAllPages(createQuery) {
  const rows = [];

  for (let page = 0; ; page++) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await createQuery().range(from, to);

    if (error) throw error;

    const batch = data || [];
    rows.push(...batch);

    if (batch.length < PAGE_SIZE) break;
  }

  return rows;
}

export function useEstoqueCalculation() {
  const {
    user,
    isAdmin,
    activeOrganization,
    organizationLoading
  } = useAuth();

  const organizationId = activeOrganization?.id || null;

  const [stockData, setStockData] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [lastMovement, setLastMovement] = useState(null);

  const mounted = useRef(false);
  const requestIdRef = useRef(0);

  const fetchAllData = useCallback(async () => {
    const requestId = ++requestIdRef.current;

    if (organizationLoading) return;

    if (!user?.id || !organizationId) {
      setStockData({});
      setError(null);
      setLastUpdate(null);
      setLastMovement(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const query = (table, columns) => () =>
        getAccessibleDataQuery(
          user.id,
          isAdmin,
          table,
          columns,
          organizationId
        );

      const [
        despesas,
        servicos,
        custos,
        insumos,
        tipos,
        movimentos,
        compraItens,
        recebimentos,
        baselines
      ] = await Promise.all([
        fetchAllPages(() =>
          query(
            'lm_lanc_despesas',
            'data,tipo_lancamento,tipo_folha,quantidade,insumo_id'
          )()
            .eq('tipo_lancamento', 'Estoque')
            .not('quantidade', 'is', null)
            .order('data', { ascending: true })
        ),

        fetchAllPages(() =>
          query(
            'lm_lanc_servicos',
            'data,folhas_gastas'
          )()
            .not('folhas_gastas', 'is', null)
            .order('data', { ascending: true })
        ),

        fetchAllPages(() =>
          query(
            'lm_lanc_custos',
            'data_lancamento,tipo_folha,tipo,quantidade'
          )()
            .order('data_lancamento', { ascending: true })
        ),

        fetchAllPages(() =>
          query(
            'lm_insumos',
            'id,nome,unidade,estoque_minimo,ativo'
          )()
            .order('nome', { ascending: true })
        ),

        fetchAllPages(() =>
          query(
            'lm_tipos_folha',
            'tipo_folha,insumo_id'
          )()
        ),

        fetchAllPages(() =>
          query(
            'lm_folhas',
            'data,insumo_id,tipo_folha,tipo_movimento,quantidade'
          )()
            .order('data', { ascending: true })
        ),

        fetchAllPages(() =>
          query(
            'lm_compras_itens',
            'id,insumo_id'
          )()
        ),

        fetchAllPages(() =>
          query(
            'lm_compras_recebimentos',
            'compra_item_id,quantidade_recebida,data_recebimento'
          )()
            .order('data_recebimento', { ascending: true })
        ),

        fetchAllPages(() =>
          query(
            'lm_estoques_inicial',
            'id,insumo_id,produto,quantidade_inicial,data_inventario'
          )()
            .order('data_inventario', { ascending: true })
        )
      ]);

      if (
        !mounted.current ||
        requestId !== requestIdRef.current
      ) return;

      const porId = new Map(
        insumos.map(item => [String(item.id), item])
      );

      const porNome = new Map(
        insumos.map(item => [norm(item.nome), String(item.id)])
      );

      const itensCompraPorId = new Map(
        compraItens.map(item => [String(item.id), item])
      );

      const folhaId = new Map();
      const folhaNome = new Map();

      tipos.forEach(item => {
        const id = item.insumo_id
          ? String(item.insumo_id)
          : porNome.get(norm(item.tipo_folha));

        if (!id || !porId.has(id)) return;

        folhaId.set(norm(item.tipo_folha), id);

        if (!folhaNome.has(id)) {
          folhaNome.set(id, item.tipo_folha);
        }
      });

      const resolveId = (id, nome) => {
        if (id && porId.has(String(id))) {
          return String(id);
        }

        return (
          folhaId.get(norm(nome)) ||
          porNome.get(norm(nome)) ||
          null
        );
      };

      // Associa cada baseline ao insumo correspondente.
      // Registros antigos sem insumo_id são resolvidos pelo nome.
      const baselinePorId = new Map();

      baselines.forEach(item => {
        const id = resolveId(item.insumo_id, item.produto);

        if (!id) return;

        if (baselinePorId.has(id)) {
          throw new Error(
            `Existe mais de uma baseline para o insumo "${item.produto || porId.get(id)?.nome}". Corrija a duplicidade antes de calcular o estoque.`
          );
        }

        baselinePorId.set(id, {
          quantidade: Number(item.quantidade_inicial) || 0,
          data: dateKey(item.data_inventario),
          produto: item.produto
        });
      });

      const rows = {};

      const ensure = (id, nome, unidade) => {
        const iid = resolveId(id, nome);
        const insumo = iid ? porId.get(iid) : null;
        const display = insumo?.nome || nome;

        if (!norm(display)) return null;

        const key = iid
          ? `I:${iid}`
          : `N:${norm(display)}`;

        if (!rows[key]) {
          const baseline = iid
            ? baselinePorId.get(iid)
            : null;

          rows[key] = {
            insumo_id: iid,
            tipo_folha: (iid && folhaNome.get(iid)) || display,
            nomeInsumo: display,
            unidade: insumo?.unidade || unidade || 'unidade',
            estoque_minimo: insumo?.estoque_minimo ?? null,

            baseline: baseline?.quantidade || 0,
            baselineDate: baseline?.data || null,

            reposicoes: 0,
            comprasRecebidas: 0,
            entradas: 0,
            saidas: 0,
            perdas: 0,
            folhasGastas: 0,
            consumoCustos: 0,

            estoqueAtual: 0,
            variacao: 0,
            auditoria: false
          };
        }

        return rows[key];
      };

      insumos.forEach(item => {
        ensure(item.id, item.nome, item.unidade);
      });

      // Inclui também registros de baseline sem cadastro de insumo,
      // preservando sua quantidade e data de referência.
      baselines.forEach(item => {
        const id = resolveId(item.insumo_id, item.produto);
        if (id) return;

        const key = `N:${norm(item.produto)}`;
        if (!norm(item.produto) || rows[key]) return;

        rows[key] = {
          insumo_id: null,
          tipo_folha: item.produto,
          nomeInsumo: item.produto,
          unidade: 'unidade',
          estoque_minimo: null,
          baseline: Number(item.quantidade_inicial) || 0,
          baselineDate: dateKey(item.data_inventario),
          reposicoes: 0,
          comprasRecebidas: 0,
          entradas: 0,
          saidas: 0,
          perdas: 0,
          folhasGastas: 0,
          consumoCustos: 0,
          estoqueAtual: 0,
          variacao: 0,
          auditoria: false
        };
      });

      let latest = null;

      const track = date => {
        const value = dateKey(date);

        if (value && (!latest || value > latest)) {
          latest = value;
        }
      };

      // Uma movimentação só entra se for posterior à baseline
      // daquele insumo. Sem baseline, considera todo o histórico.
      const isAfterBaseline = (row, date) => {
        if (!row.baselineDate) return true;

        const movementDate = dateKey(date);

        return Boolean(
          movementDate &&
          movementDate > row.baselineDate
        );
      };

      // 1. Reposições lançadas em Despesas.
      despesas.forEach(item => {
        const quantidade = Number(item.quantidade);

        if (!Number.isFinite(quantidade) || quantidade <= 0) {
          return;
        }

        const nome = item.insumo_id
          ? porId.get(String(item.insumo_id))?.nome
          : item.tipo_folha;

        const row = ensure(item.insumo_id, nome);

        if (!row || !isAfterBaseline(row, item.data)) return;

        row.reposicoes += quantidade;
        track(item.data);
      });

      // 2. Consumo dos serviços.
      servicos.forEach(item => {
        if (!Array.isArray(item.folhas_gastas)) return;

        item.folhas_gastas.forEach(folha => {
          const quantidade = Number(folha.quantidade);

          if (
            folha.e_rascunho ||
            !norm(folha.tipo_folha) ||
            !Number.isFinite(quantidade) ||
            quantidade <= 0
          ) return;

          const row = ensure(null, folha.tipo_folha);

          if (!row || !isAfterBaseline(row, item.data)) return;

          row.folhasGastas += quantidade;
          track(item.data);
        });
      });

      // 3. Consumos e perdas registrados em Custos.
      custos.forEach(item => {
        const quantidade = Number(item.quantidade);
        const tipo = norm(item.tipo);

        if (
          !Number.isFinite(quantidade) ||
          quantidade <= 0 ||
          !norm(item.tipo_folha) ||
          !['CONSUMO', 'PERDA'].includes(tipo)
        ) return;

        const row = ensure(null, item.tipo_folha);

        if (!row || !isAfterBaseline(row, item.data_lancamento)) {
          return;
        }

        if (tipo === 'CONSUMO') {
          row.consumoCustos += quantidade;
        } else {
          row.perdas += quantidade;
        }

        track(item.data_lancamento);
      });

      // 4. Movimentações manuais.
      movimentos.forEach(item => {
        const quantidade = Number(item.quantidade);
        const tipo = norm(item.tipo_movimento);

        if (
          !Number.isFinite(quantidade) ||
          quantidade <= 0 ||
          !['ENTRADA', 'SAIDA', 'PERDA'].includes(tipo)
        ) return;

        const nome = item.insumo_id
          ? porId.get(String(item.insumo_id))?.nome
          : item.tipo_folha;

        const row = ensure(item.insumo_id, nome);

        if (!row || !isAfterBaseline(row, item.data)) return;

        if (tipo === 'ENTRADA') row.entradas += quantidade;
        if (tipo === 'SAIDA') row.saidas += quantidade;
        if (tipo === 'PERDA') row.perdas += quantidade;

        track(item.data);
      });

      // 5. Compras: somente recebimentos efetivos.
      recebimentos.forEach(recebimento => {
        const quantidade = Number(
          recebimento.quantidade_recebida
        );

        if (!Number.isFinite(quantidade) || quantidade <= 0) {
          return;
        }

        const itemCompra = itensCompraPorId.get(
          String(recebimento.compra_item_id)
        );

        if (!itemCompra?.insumo_id) return;

        const row = ensure(itemCompra.insumo_id, null);

        if (
          !row ||
          !isAfterBaseline(row, recebimento.data_recebimento)
        ) return;

        row.comprasRecebidas += quantidade;
        track(recebimento.data_recebimento);
      });

      // 6. Saldo final.
      Object.values(rows).forEach(item => {
        item.estoqueAtual =
          item.baseline +
          item.reposicoes +
          item.comprasRecebidas +
          item.entradas -
          item.folhasGastas -
          item.saidas -
          item.consumoCustos -
          item.perdas;

        item.variacao =
          item.estoqueAtual - item.baseline;

        item.auditoria = item.estoqueAtual < 0;
      });

      const output = {};

      Object.values(rows).forEach(item => {
        const key = item.insumo_id || norm(item.nomeInsumo);
        output[key] = item;
      });

      if (
        !mounted.current ||
        requestId !== requestIdRef.current
      ) return;

      setStockData(output);
      setLastUpdate(new Date());
      setLastMovement(latest);
      setError(null);

    } catch (e) {
      if (
        !mounted.current ||
        requestId !== requestIdRef.current
      ) return;

      console.error('Erro ao calcular estoque:', e);

      setError(
        e.message ||
        'Não foi possível calcular o estoque.'
      );

    } finally {
      if (
        mounted.current &&
        requestId === requestIdRef.current
      ) {
        setLoading(false);
      }
    }
  }, [
    user?.id,
    isAdmin,
    organizationId,
    organizationLoading
  ]);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
      requestIdRef.current++;
    };
  }, []);

  useEffect(() => {
    if (organizationLoading) {
      setLoading(true);
      return;
    }

    if (!user?.id || !organizationId) {
      requestIdRef.current++;
      setStockData({});
      setError(null);
      setLastUpdate(null);
      setLastMovement(null);
      setLoading(false);
      return;
    }

    setStockData({});
    setLoading(true);
    setError(null);

    fetchAllData();

    const channel = supabase.channel(
      `stock-updates-${user.id}-${organizationId}`
    );

    const tables = [
      'lm_estoques_inicial',
      'lm_lanc_despesas',
      'lm_lanc_servicos',
      'lm_lanc_custos',
      'lm_folhas',
      'lm_tipos_folha',
      'lm_insumos',
      'lm_compras_itens',
      'lm_compras_recebimentos'
    ];

    tables.forEach(table => {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
          filter: `organizacao_id=eq.${organizationId}`
        },
        fetchAllData
      );
    });

    channel.subscribe();

    return () => {
      requestIdRef.current++;
      supabase.removeChannel(channel);
    };
  }, [
    user?.id,
    organizationId,
    organizationLoading,
    fetchAllData
  ]);

  return {
    stockData,
    loading,
    isLoading: loading,
    error,
    refresh: fetchAllData,
    lastUpdate,
    lastMovement
  };
}
