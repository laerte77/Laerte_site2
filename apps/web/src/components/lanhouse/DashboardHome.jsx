import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Wallet, Users, ArrowUp, ArrowDown, ShoppingCart, CreditCard,
  CalendarClock, AlertTriangle, CheckCircle2, Printer, Activity, TrendingUp
} from 'lucide-react';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { getAccessibleDataQuery } from '@/lib/dataAccessUtils';
import KPICard from '@/components/ui/KPICard';
import NeonCard from '@/components/ui/NeonCard';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';

const months = ['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];

const monthNames = [
  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'
];

const years = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);

const fmt = v => new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
}).format(Number(v || 0));

const dateKey = (y, m, d) =>
  `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;

const getMonth = d => Number(String(d).slice(5,7)) - 1;

export default function DashboardHome() {
  const { user, isAdmin, activeOrganization, organizationLoading } = useAuth();
  const now = new Date();

  const [filters, setFilters] = useState({
    year: now.getFullYear(),
    month: now.getMonth()
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [data, setData] = useState({
    saldoGeral: 0,
    entradas: 0,
    despesas: 0,
    saldo: 0,
    dizimosOfertasPeriodo: 0,
    clientes: 0,
    pedidos: 0,
    debitos: 0,
    aReceber: 0,
    despesasPrevistas: 0,
    topClientes: [],
    topServicos: [],
    entradasChart: [],
    despesasChart: []
  });

  const fetchData = useCallback(async () => {
    if (!user || organizationLoading) return;

    if (!activeOrganization?.id) {
      setError('Selecione a organização LM Impressões.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { year, month } = filters;

      const start = dateKey(
        year,
        month === 'all' ? 1 : Number(month) + 1,
        1
      );

      const end = month === 'all'
        ? dateKey(year, 12, 31)
        : dateKey(
            year,
            Number(month) + 1,
            new Date(year, Number(month) + 1, 0).getDate()
          );

      const ys = dateKey(year, 1, 1);
      const ye = dateKey(year, 12, 31);

      const orgQuery = (table, columns) =>
        getAccessibleDataQuery(
          user.id,
          isAdmin,
          table,
          columns,
          activeOrganization.id
        );

      // Busca todos os registros em páginas de até 1.000.
      // Evita que o limite padrão do Supabase corte o histórico.
      const fetchAll = async query => {
        const pageSize = 1000;
        const rows = [];
        let from = 0;

        while (true) {
          const { data: page, error } = await query.range(
            from,
            from + pageSize - 1
          );

          if (error) throw error;

          const currentPage = page || [];
          rows.push(...currentPage);

          if (currentPage.length < pageSize) break;

          from += pageSize;
        }

        return { data: rows, error: null };
      };

      const [
        servRes,
        despRes,
        cliRes,
        pedRes,
        debRes,
        prevRes,
        allServRes,
        allDespRes,
        allDizimosRes,
        dizimosPeriodoRes,
        despAnoRes,
        recRes
      ] = await Promise.all([
        fetchAll(
          orgQuery(
            'lm_lanc_servicos',
            'id,data,valor,status_financeiro,cliente,cliente_id,lm_servicos(servico)'
          )
          .gte('data', start)
          .lte('data', end)
        ),

        fetchAll(
          orgQuery('lm_lanc_despesas', 'data,valor')
            .gte('data', start)
            .lte('data', end)
        ),

        fetchAll(
          orgQuery('lm_clientes', 'id')
        ),

        fetchAll(
          orgQuery('lm_pedidos', 'data_pedido,status')
            .gte('data_pedido', start)
            .lte('data_pedido', end)
        ),

        fetchAll(
          orgQuery('lm_clientes_debito', 'id,cliente,status,valor')
            .in('status', ['DEVENDO', 'PARCIAL'])
        ),

        fetchAll(
          orgQuery('lm_despesas_previstas', 'data_vencimento,valor,status')
            .gte('data_vencimento', start)
            .lte('data_vencimento', end)
        ),

        fetchAll(
          orgQuery('lm_lanc_servicos', 'id,data,valor,status_financeiro')
            .order('id', { ascending: true })
        ),

        fetchAll(
          orgQuery('lm_lanc_despesas', 'valor')
        ),

        fetchAll(
          orgQuery('lm_dizimos_ofertas', 'valor')
        ),

        fetchAll(
          orgQuery('lm_dizimos_ofertas', 'data,valor')
            .gte('data', start)
            .lte('data', end)
        ),

        fetchAll(
          orgQuery('lm_lanc_despesas', 'data,valor')
            .gte('data', ys)
            .lte('data', ye)
        ),

        fetchAll(
          orgQuery(
            'lm_recebimentos',
            'id,lanc_servico_id,debito_id,data,valor'
          )
          .order('id', { ascending: true })
        )
      ]);

      const results = [
        servRes,
        despRes,
        cliRes,
        pedRes,
        debRes,
        prevRes,
        allServRes,
        allDespRes,
        allDizimosRes,
        dizimosPeriodoRes,
        despAnoRes,
        recRes
      ];

      const err = results.find(r => r.error)?.error;

      if (err) throw err;

      const soma = arr =>
        arr.reduce((total, item) => total + Number(item.valor || 0), 0);

      const serv = servRes.data || [];
      const recebimentos = recRes.data || [];

      const despesas = soma(despRes.data || []);
      const totalDizimos = soma(allDizimosRes.data || []);
      const dizimosPeriodo = soma(dizimosPeriodoRes.data || []);

      // Agrupa os recebimentos por serviço e débito.
      const recebidoServico = new Map();
      const recebidoDebito = new Map();

      recebimentos.forEach(r => {
        if (r.lanc_servico_id) {
          recebidoServico.set(
            r.lanc_servico_id,
            (recebidoServico.get(r.lanc_servico_id) || 0) +
              Number(r.valor || 0)
          );
        }

        if (r.debito_id) {
          recebidoDebito.set(
            r.debito_id,
            (recebidoDebito.get(r.debito_id) || 0) +
              Number(r.valor || 0)
          );
        }
      });

      // Serviços pagos sem recebimento vinculado.
      // Mantém a compatibilidade com registros históricos.
      const pagosAntigos = (allServRes.data || []).filter(
        s =>
          s.status_financeiro === 'PAGO' &&
          !recebidoServico.has(s.id)
      );

      // Calcula somente o saldo ainda pendente dos serviços.
      const pendenteServicos = (allServRes.data || [])
        .filter(s =>
          ['DEVENDO', 'PARCIAL'].includes(s.status_financeiro)
        )
        .reduce((total, s) => {
          return total + Math.max(
            0,
            Number(s.valor || 0) -
              (recebidoServico.get(s.id) || 0)
          );
        }, 0);

      // Calcula os débitos manuais pendentes.
      const pendenteDebitos = (debRes.data || [])
        .reduce((total, d) => {
          return total + Math.max(
            0,
            Number(d.valor || 0) -
              (recebidoDebito.get(d.id) || 0)
          );
        }, 0);

      const aReceber = pendenteServicos + pendenteDebitos;

      // Entradas efetivamente recebidas no período.
      const recebimentosPeriodo = recebimentos.filter(
        r => r.data >= start && r.data <= end
      );

      const recebimentosAno = recebimentos.filter(
        r => r.data >= ys && r.data <= ye
      );

      const pagosPeriodo = pagosAntigos.filter(
        s => s.data >= start && s.data <= end
      );

      const pagosAno = pagosAntigos.filter(
        s => s.data >= ys && s.data <= ye
      );

      const entradas =
        soma(recebimentosPeriodo) +
        soma(pagosPeriodo);

      const saldo =
        entradas -
        despesas -
        dizimosPeriodo;

      // Saldo geral considera todo o histórico.
      const saldoGeral =
        soma(recebimentos) +
        soma(pagosAntigos) -
        soma(allDespRes.data || []) -
        totalDizimos;

      const debitos = new Set(
        (debRes.data || []).map(d => d.cliente)
      ).size;

      // Ranking de clientes e serviços.
      const clientesMap = {};
      const servicosMap = {};

      serv.forEach(i => {
        const cliente = i.cliente || 'Outros';
        const servico = i.lm_servicos?.servico || 'Outros';

        clientesMap[cliente] =
          (clientesMap[cliente] || 0) + Number(i.valor || 0);

        servicosMap[servico] =
          (servicosMap[servico] || 0) + Number(i.valor || 0);
      });

      const topClientes = Object.entries(clientesMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);

      const topServicos = Object.entries(servicosMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);

      // Gráficos mensais.
      const entradasChart = months.map(name => ({
        name,
        Entradas: 0
      }));

      const despesasChart = months.map(name => ({
        name,
        Despesas: 0
      }));

      [...recebimentosAno, ...pagosAno].forEach(i => {
        const m = getMonth(i.data);

        if (m >= 0 && m < 12) {
          entradasChart[m].Entradas += Number(i.valor || 0);
        }
      });

      (despAnoRes.data || []).forEach(i => {
        const m = getMonth(i.data);

        if (m >= 0 && m < 12) {
          despesasChart[m].Despesas += Number(i.valor || 0);
        }
      });

      setData({
        saldoGeral,
        entradas,
        despesas,
        saldo,
        dizimosOfertasPeriodo: dizimosPeriodo,
        clientes: cliRes.data?.length || 0,
        pedidos: pedRes.data?.length || 0,
        debitos,
        aReceber,
        despesasPrevistas: soma(prevRes.data || []),
        topClientes,
        topServicos,
        entradasChart,
        despesasChart
      });

    } catch (e) {
      console.error('Erro no Dashboard LM:', e);
      setError(
        e?.message || 'Não foi possível carregar o dashboard.'
      );
    } finally {
      setLoading(false);
    }
  }, [
    user,
    isAdmin,
    activeOrganization?.id,
    organizationLoading,
    filters
  ]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const percentualDespesas = data.entradas > 0
    ? Math.min(data.despesas / data.entradas * 100, 100)
    : 0;

  const alertas = useMemo(() => {
    const a = [];

    if (data.debitos > 0) {
      a.push({
        icon: CreditCard,
        title: `${data.debitos} cliente(s) com débito`,
        description: 'Existem valores pendentes de recebimento.'
      });
    }

    if (data.despesasPrevistas > 0) {
      a.push({
        icon: CalendarClock,
        title: 'Despesas previstas',
        description:
          `Há ${fmt(data.despesasPrevistas)} em compromissos para o período.`
      });
    }

    if (data.saldo < 0) {
      a.push({
        icon: AlertTriangle,
        title: 'Saldo do período negativo',
        description:
          'Despesas e dízimos/ofertas ultrapassaram as entradas.'
      });
    }

    return a;
  }, [data]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center">
        <Activity className="mb-3 h-10 w-10 animate-pulse text-[hsl(var(--neon-lanhouse))]" />
        <p className="text-muted-foreground">
          Carregando LM Impressões...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-7xl p-4">
        <NeonCard colorScheme="lanhouse" className="p-8 text-center">
          <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-destructive" />
          <p className="font-semibold text-destructive">
            Erro ao carregar o painel
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {error}
          </p>
        </NeonCard>
      </div>
    );
  }

  return (
    <div className="relative mx-auto w-full max-w-[1400px] space-y-5 p-2 md:space-y-6 md:p-3">

      <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[hsl(var(--neon-lanhouse)/.10)] blur-3xl" />

      <div className="relative flex flex-col gap-5 rounded-2xl border border-[hsl(var(--neon-lanhouse)/.20)] bg-card/55 p-5 backdrop-blur-md lg:flex-row lg:items-center lg:justify-between">

        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[hsl(var(--neon-lanhouse)/.30)] bg-[hsl(var(--neon-lanhouse)/.08)]">
            <Printer className="h-6 w-6 text-[hsl(var(--neon-lanhouse))]" />
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.25em] text-[hsl(var(--neon-lanhouse))]">
              Gestão Inteligente
            </p>
            <h1 className="text-2xl font-black md:text-3xl">
              LM Impressões
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Visão financeira e operacional do negócio
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 rounded-xl border border-border bg-background/40 p-2">
          <Select
            value={String(filters.month)}
            onValueChange={v =>
              setFilters(p => ({
                ...p,
                month: v === 'all' ? 'all' : Number(v)
              }))
            }
          >
            <SelectTrigger className="w-[145px]">
              <SelectValue />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value="all">Todos os meses</SelectItem>

              {monthNames.map((m, i) => (
                <SelectItem key={m} value={String(i)}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={String(filters.year)}
            onValueChange={v =>
              setFilters(p => ({
                ...p,
                year: Number(v)
              }))
            }
          >
            <SelectTrigger className="w-[95px]">
              <SelectValue />
            </SelectTrigger>

            <SelectContent>
              {years.map(y => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr_1fr]">

        <NeonCard colorScheme="lanhouse" className="p-6">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
            <Wallet className="h-4 w-4 text-[hsl(var(--neon-lanhouse))]" />
            Saldo Geral
          </div>

          <div className={`mt-3 text-3xl font-black ${data.saldoGeral >= 0 ? 'text-[hsl(var(--neon-lanhouse))]' : 'text-destructive'}`}>
            {fmt(data.saldoGeral)}
          </div>

          <p className="mt-2 text-xs text-muted-foreground">
            Acumulado histórico
          </p>
        </NeonCard>

        <KPICard
          colorScheme="lanhouse"
          icon={ArrowUp}
          label="Entradas • Período"
          value={data.entradas}
          isCurrency
          iconColor="lanhouse"
          className="w-full"
        />

        <KPICard
          colorScheme="lanhouse"
          icon={ArrowDown}
          label="Despesas • Período"
          value={data.despesas}
          isCurrency
          iconColor="orange"
          className="w-full"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">

        <KPICard
          colorScheme="lanhouse"
          icon={TrendingUp}
          label="Saldo • Período"
          value={data.saldo}
          isCurrency
          iconColor="lanhouse"
          className="w-full"
        />

        <KPICard
          colorScheme="lanhouse"
          icon={Users}
          label="Clientes"
          value={data.clientes}
          iconColor="lanhouse"
          className="w-full"
        />

        <KPICard
          colorScheme="lanhouse"
          icon={ShoppingCart}
          label="Pedidos"
          value={data.pedidos}
          iconColor="lanhouse"
          className="w-full"
        />

        <KPICard
          colorScheme="lanhouse"
          icon={CreditCard}
          label="Clientes com Débito"
          value={data.debitos}
          iconColor="orange"
          className="w-full"
        />

        <KPICard
          colorScheme="lanhouse"
          icon={Wallet}
          label="Valores a Receber"
          value={data.aReceber}
          isCurrency
          iconColor="lanhouse"
          className="w-full"
        />
      </div>

      <NeonCard colorScheme="lanhouse" className="p-5">

        <div className="flex justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              Resumo Financeiro
            </p>
            <h3 className="mt-1 text-lg font-semibold">
              Composição do período
            </h3>
          </div>

          <div className="text-right">
            <p className="text-xs text-muted-foreground">
              Despesas consomem
            </p>
            <p className="text-2xl font-black text-[hsl(var(--neon-lanhouse))]">
              {percentualDespesas.toFixed(1)}%
            </p>
          </div>
        </div>

        <div className="mt-5 h-3 overflow-hidden rounded-full bg-border">
          <div
            className="h-full rounded-full bg-[hsl(var(--neon-lanhouse))]"
            style={{ width: `${percentualDespesas}%` }}
          />
        </div>

        <div className="mt-3 flex flex-wrap justify-between gap-3 text-xs text-muted-foreground">
          <span>
            Entradas <b className="text-foreground">{fmt(data.entradas)}</b>
          </span>

          <span>
            Despesas <b className="text-foreground">{fmt(data.despesas)}</b>
          </span>

          <span>
            Dízimos/Ofertas <b className="text-foreground">{fmt(data.dizimosOfertasPeriodo)}</b>
          </span>
        </div>
      </NeonCard>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">

        {[
          {
            title: 'Top 5 Clientes',
            items: data.topClientes,
            color: 'text-[hsl(var(--neon-lanhouse))]'
          },
          {
            title: 'Top 5 Serviços',
            items: data.topServicos,
            color: 'text-cyan-300'
          }
        ].map((group, idx) => (
          <NeonCard
            key={group.title}
            colorScheme="lanhouse"
            className="p-5"
          >
            <h3 className="mb-4 text-lg font-semibold">
              {group.title}
            </h3>

            {group.items.length ? (
              group.items.map(([name, value], i) => (
                <div key={name} className="mb-4">

                  <div className="mb-1 flex justify-between gap-3 text-sm">
                    <span className="truncate">
                      {String(i + 1).padStart(2, '0')} • {name}
                    </span>

                    <b className={group.color}>
                      {fmt(value)}
                    </b>
                  </div>

                  <div className="h-2 overflow-hidden rounded-full bg-border">
                    <div
                      className={`h-full rounded-full ${idx ? 'bg-cyan-300' : 'bg-[hsl(var(--neon-lanhouse))]'}`}
                      style={{
                        width: `${Math.max(
                          value / (group.items[0][1] || 1) * 100,
                          8
                        )}%`
                      }}
                    />
                  </div>

                </div>
              ))
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Nenhum dado no período.
              </p>
            )}
          </NeonCard>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">

        <NeonCard colorScheme="lanhouse" className="h-[340px] p-5">
          <h3 className="mb-4 text-lg font-semibold">
            Entradas Mês a Mês
          </h3>

          <ResponsiveContainer width="100%" height="85%">
            <LineChart data={data.entradasChart}>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="hsl(var(--border))"
              />

              <XAxis
                dataKey="name"
                tickLine={false}
                axisLine={false}
                fontSize={11}
              />

              <YAxis
                tickLine={false}
                axisLine={false}
                fontSize={11}
              />

              <Tooltip formatter={fmt} />

              <Line
                type="monotone"
                dataKey="Entradas"
                stroke="hsl(var(--neon-lanhouse))"
                strokeWidth={3}
              />
            </LineChart>
          </ResponsiveContainer>
        </NeonCard>

        <NeonCard colorScheme="lanhouse" className="h-[340px] p-5">
          <h3 className="mb-4 text-lg font-semibold">
            Despesas Mês a Mês
          </h3>

          <ResponsiveContainer width="100%" height="85%">
            <BarChart data={data.despesasChart}>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="hsl(var(--border))"
              />

              <XAxis
                dataKey="name"
                tickLine={false}
                axisLine={false}
                fontSize={11}
              />

              <YAxis
                tickLine={false}
                axisLine={false}
                fontSize={11}
              />

              <Tooltip formatter={fmt} />

              <Bar
                dataKey="Despesas"
                fill="hsl(var(--destructive))"
                radius={[5, 5, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </NeonCard>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">

        <KPICard
          colorScheme="lanhouse"
          icon={CalendarClock}
          label="Despesas Previstas"
          value={data.despesasPrevistas}
          isCurrency
          iconColor="orange"
          className="w-full"
        />

        <NeonCard colorScheme="lanhouse" className="p-5">
          <h3 className="font-semibold">
            Atividade do período
          </h3>

          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border p-3">
              <span className="text-xs text-muted-foreground">
                Clientes
              </span>
              <p className="mt-1 font-bold">{data.clientes}</p>
            </div>

            <div className="rounded-xl border p-3">
              <span className="text-xs text-muted-foreground">
                Pedidos
              </span>
              <p className="mt-1 font-bold">{data.pedidos}</p>
            </div>
          </div>
        </NeonCard>
      </div>

      <NeonCard colorScheme="lanhouse" className="p-5">
        <h3 className="mb-4 text-lg font-semibold">
          Atenção do LM Impressões
        </h3>

        {alertas.length ? (
          alertas.map((a, i) => (
            <div
              key={i}
              className="mb-3 rounded-xl border border-orange-400/15 bg-orange-400/5 p-4"
            >
              <a.icon className="mb-2 h-5 w-5 text-orange-300" />

              <p className="font-semibold">
                {a.title}
              </p>

              <p className="mt-1 text-xs text-muted-foreground">
                {a.description}
              </p>
            </div>
          ))
        ) : (
          <div className="py-6 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-[hsl(var(--neon-lanhouse))]" />
            <p className="mt-2 font-semibold">
              Tudo em ordem
            </p>
          </div>
        )}
      </NeonCard>

    </div>
  );
}
