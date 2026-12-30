import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/lib/customSupabaseClient';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { getAccessibleDataQuery } from '@/lib/dataAccessUtils';

const norm = v =>
  String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();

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
      const [
        d,
        s,
        c,
        i,
        t,
        m,
        compraItensResult,
        recebimentosResult
      ] = await Promise.all([
        getAccessibleDataQuery(
          user.id,
          isAdmin,
          'lm_lanc_despesas',
          'data,tipo_lancamento,tipo_folha,quantidade,insumo_id',
          organizationId
        )
          .eq('tipo_lancamento', 'Estoque')
          .not('quantidade', 'is', null),

        getAccessibleDataQuery(
          user.id,
          isAdmin,
          'lm_lanc_servicos',
          'data,folhas_gastas',
          organizationId
        )
          .not('folhas_gastas', 'is', null),

        getAccessibleDataQuery(
          user.id,
          isAdmin,
          'lm_lanc_custos',
          'data_lancamento,tipo_folha,tipo,quantidade',
          organizationId
        ),

        getAccessibleDataQuery(
          user.id,
          isAdmin,
          'lm_insumos',
          'id,nome,unidade,estoque_minimo,ativo',
          organizationId
        ),

        getAccessibleDataQuery(
          user.id,
          isAdmin,
          'lm_tipos_folha',
          'tipo_folha,insumo_id',
          organizationId
        ),

        getAccessibleDataQuery(
          user.id,
          isAdmin,
          'lm_folhas',
          'data,insumo_id,tipo_folha,tipo_movimento,quantidade',
          organizationId
        ),

        getAccessibleDataQuery(
          user.id,
          isAdmin,
          'lm_compras_itens',
          'id,insumo_id',
          organizationId
        ),

        getAccessibleDataQuery(
          user.id,
          isAdmin,
          'lm_compras_recebimentos',
          'compra_item_id,quantidade_recebida,data_recebimento',
          organizationId
        )
      ]);

      const results = [
        d,
        s,
        c,
        i,
        t,
        m,
        compraItensResult,
        recebimentosResult
      ];

      for (const result of results) {
        if (result.error) throw result.error;
      }

      // Impede que uma resposta de uma organização anterior
      // sobrescreva os dados da organização atualmente selecionada.
      if (
        !mounted.current ||
        requestId !== requestIdRef.current
      ) return;

      const despesas = d.data || [];
      const servicos = s.data || [];
      const custos = c.data || [];
      const insumos = i.data || [];
      const tipos = t.data || [];
      const movimentos = m.data || [];
      const compraItens = compraItensResult.data || [];
      const recebimentos = recebimentosResult.data || [];

      const porId = new Map(
        insumos.map(item => [String(item.id), item])
      );

      const porNome = new Map(
        insumos.map(item => [
          norm(item.nome),
          String(item.id)
        ])
      );

      const itensCompraPorId = new Map(
        compraItens.map(item => [
          String(item.id),
          item
        ])
      );

      const folhaId = new Map();
      const folhaNome = new Map();

      tipos.forEach(item => {
        if (
          item.insumo_id &&
          porId.has(String(item.insumo_id))
        ) {
          folhaId.set(
            norm(item.tipo_folha),
            String(item.insumo_id)
          );

          if (!folhaNome.has(String(item.insumo_id))) {
            folhaNome.set(
              String(item.insumo_id),
              item.tipo_folha
            );
          }
        } else if (porNome.has(norm(item.tipo_folha))) {
          folhaId.set(
            norm(item.tipo_folha),
            porNome.get(norm(item.tipo_folha))
          );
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
          rows[key] = {
            insumo_id: iid,
            tipo_folha: folhaNome.get(iid) || display,
            nomeInsumo: display,
            unidade: insumo?.unidade || unidade || 'unidade',
            estoque_minimo: insumo?.estoque_minimo ?? null,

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

      let latest = null;

      const track = date => {
        if (
          date &&
          (!latest || String(date) > String(latest))
        ) {
          latest = date;
        }
      };

      // 1. Reposições antigas lançadas em Despesas.
      // O histórico anterior continua sendo considerado.
      despesas.forEach(item => {
        const quantidade = Number(item.quantidade);

        if (
          !Number.isFinite(quantidade) ||
          quantidade <= 0
        ) {
          return;
        }

        const nome = item.insumo_id
          ? porId.get(String(item.insumo_id))?.nome
          : item.tipo_folha;

        if (!item.insumo_id && !norm(nome)) return;

        const row = ensure(item.insumo_id, nome);

        if (!row) return;

        row.reposicoes += quantidade;
        track(item.data);
      });

      // 2. Consumo dos serviços.
      // Rascunhos não descontam estoque.
      servicos.forEach(item => {
        if (!Array.isArray(item.folhas_gastas)) return;

        item.folhas_gastas.forEach(folha => {
          const quantidade = Number(folha.quantidade);

          if (
            folha.e_rascunho ||
            !norm(folha.tipo_folha) ||
            !Number.isFinite(quantidade) ||
            quantidade <= 0
          ) {
            return;
          }

          const row = ensure(null, folha.tipo_folha);

          if (!row) return;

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
          !norm(item.tipo_folha)
        ) {
          return;
        }

        if (tipo !== 'CONSUMO' && tipo !== 'PERDA') {
          return;
        }

        const row = ensure(null, item.tipo_folha);

        if (!row) return;

        if (tipo === 'CONSUMO') {
          row.consumoCustos += quantidade;
        }

        if (tipo === 'PERDA') {
          row.perdas += quantidade;
        }

        track(item.data_lancamento);
      });

      // 4. Movimentações manuais da tela Lançamento de Folhas.
      movimentos.forEach(item => {
        const quantidade = Number(item.quantidade);
        const tipo = norm(item.tipo_movimento);

        if (
          !Number.isFinite(quantidade) ||
          quantidade <= 0
        ) {
          return;
        }

        if (!['ENTRADA', 'SAIDA', 'PERDA'].includes(tipo)) {
          return;
        }

        const nome = item.insumo_id
          ? porId.get(String(item.insumo_id))?.nome
          : item.tipo_folha;

        if (!item.insumo_id && !norm(nome)) return;

        const row = ensure(item.insumo_id, nome);

        if (!row) return;

        if (tipo === 'ENTRADA') {
          row.entradas += quantidade;
        }

        if (tipo === 'SAIDA') {
          row.saidas += quantidade;
        }

        if (tipo === 'PERDA') {
          row.perdas += quantidade;
        }

        track(item.data);
      });

      // 5. Compras novas: somente recebimentos efetivos.
      // A quantidade comprada ou ainda pendente não entra no saldo.
      recebimentos.forEach(recebimento => {
        const quantidade = Number(
          recebimento.quantidade_recebida
        );

        if (
          !Number.isFinite(quantidade) ||
          quantidade <= 0
        ) {
          return;
        }

        const itemCompra = itensCompraPorId.get(
          String(recebimento.compra_item_id)
        );

        if (!itemCompra?.insumo_id) return;

        const row = ensure(itemCompra.insumo_id, null);

        if (!row) return;

        row.comprasRecebidas += quantidade;
        track(recebimento.data_recebimento);
      });

      // 6. Cálculo final do estoque.
      Object.values(rows).forEach(item => {
        item.estoqueAtual =
          item.reposicoes +
          item.comprasRecebidas +
          item.entradas -
          item.folhasGastas -
          item.saidas -
          item.consumoCustos -
          item.perdas;

        item.variacao = item.estoqueAtual;
        item.auditoria = item.estoqueAtual < 0;
      });

      const output = {};

      Object.values(rows).forEach(item => {
        const key =
          item.insumo_id ||
          norm(item.nomeInsumo);

        output[key] = item;
      });

      if (
        !mounted.current ||
        requestId !== requestIdRef.current
      ) return;

      setStockData(output);
      setLastUpdate(new Date());
      setLastMovement(latest);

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

    [
      'lm_lanc_despesas',
      'lm_lanc_servicos',
      'lm_lanc_custos',
      'lm_folhas',
      'lm_tipos_folha',
      'lm_insumos',
      'lm_compras_itens',
      'lm_compras_recebimentos'
    ].forEach(table => {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
          filter: `user_id=eq.${user.id}`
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
