import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Download,
  Search,
  RefreshCw,
  Loader2,
  PackageSearch,
  PackageCheck,
  Truck,
  CalendarDays
} from 'lucide-react';

import { useEstoqueCalculation } from '@/hooks/useEstoqueCalculation';
import { supabase } from '@/lib/customSupabaseClient';
import { useAuth } from '@/contexts/SupabaseAuthContext';

import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription
} from '@/components/ui/card';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';

import { ScrollArea } from '@/components/ui/scroll-area';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';

import { format } from 'date-fns';
import * as XLSX from 'xlsx';

import EstoqueAtualCard from './EstoqueAtualCard';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/ui/use-toast';

const qty = value =>
  Number(value || 0).toLocaleString('pt-BR', {
    maximumFractionDigits: 3
  });

const moeda = value =>
  Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });

const collator = new Intl.Collator('pt-BR', {
  sensitivity: 'base',
  numeric: true
});

const hojeLocal = () => {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-');
};

export default function ControleEstoque() {
  const { user } = useAuth();
  const { toast } = useToast();

  const {
    stockData,
    loading,
    refresh,
    lastUpdate,
    error
  } = useEstoqueCalculation();

  const [searchTerm, setSearchTerm] = useState('');

  const [comprasPendentes, setComprasPendentes] = useState([]);
  const [loadingCompras, setLoadingCompras] = useState(false);

  const [modalAberto, setModalAberto] = useState(false);
  const [itemSelecionado, setItemSelecionado] = useState(null);

  const [quantidadeRecebida, setQuantidadeRecebida] = useState('');
  const [dataRecebimento, setDataRecebimento] = useState(hojeLocal);
  const [observacoesRecebimento, setObservacoesRecebimento] = useState('');

  const [salvandoRecebimento, setSalvandoRecebimento] = useState(false);

  const items = useMemo(
    () =>
      Object.values(stockData).sort((a, b) =>
        collator.compare(
          a.nomeInsumo || a.tipo_folha || '',
          b.nomeInsumo || b.tipo_folha || ''
        )
      ),
    [stockData]
  );

  const filtered = useMemo(
    () =>
      items.filter(item =>
        `${item.nomeInsumo || ''} ${item.tipo_folha || ''} ${item.unidade || ''}`
          .toLowerCase()
          .includes(searchTerm.trim().toLowerCase())
      ),
    [items, searchTerm]
  );

  // Busca compras e calcula o saldo ainda não recebido.
  const fetchComprasPendentes = useCallback(async () => {
    if (!user) {
      setComprasPendentes([]);
      return;
    }

    setLoadingCompras(true);

    try {
      const [
        comprasResult,
        itensResult,
        recebimentosResult,
        insumosResult
      ] = await Promise.all([
        supabase
          .from('lm_compras')
          .select('id,data_compra,descricao')
          .eq('user_id', user.id)
          .order('data_compra', { ascending: false }),

        supabase
          .from('lm_compras_itens')
          .select('id,compra_id,insumo_id,quantidade_comprada,valor_unitario,valor_total')
          .eq('user_id', user.id),

        supabase
          .from('lm_compras_recebimentos')
          .select('compra_item_id,quantidade_recebida')
          .eq('user_id', user.id),

        supabase
          .from('lm_insumos')
          .select('id,nome,unidade')
          .eq('user_id', user.id)
      ]);

      const results = [
        comprasResult,
        itensResult,
        recebimentosResult,
        insumosResult
      ];

      for (const result of results) {
        if (result.error) throw result.error;
      }

      const compras = comprasResult.data || [];
      const itensCompra = itensResult.data || [];
      const recebimentos = recebimentosResult.data || [];
      const insumos = insumosResult.data || [];

      const comprasPorId = new Map(
        compras.map(compra => [String(compra.id), compra])
      );

      const insumosPorId = new Map(
        insumos.map(insumo => [String(insumo.id), insumo])
      );

      const recebidosPorItem = new Map();

      recebimentos.forEach(recebimento => {
        const id = String(recebimento.compra_item_id);
        const quantidade = Number(recebimento.quantidade_recebida) || 0;

        recebidosPorItem.set(
          id,
          (recebidosPorItem.get(id) || 0) + quantidade
        );
      });

      const pendentes = itensCompra
        .map(item => {
          const compra = comprasPorId.get(String(item.compra_id));
          const insumo = insumosPorId.get(String(item.insumo_id));

          const comprado = Number(item.quantidade_comprada) || 0;

          const recebido =
            recebidosPorItem.get(String(item.id)) || 0;

          const pendente = Math.max(0, comprado - recebido);

          return {
            id: item.id,
            compra_id: item.compra_id,
            insumo_id: item.insumo_id,

            descricaoCompra: compra?.descricao || 'Compra sem descrição',
            dataCompra: compra?.data_compra || null,

            nomeInsumo: insumo?.nome || 'Insumo não encontrado',
            unidade: insumo?.unidade || 'unidade',

            comprado,
            recebido,
            pendente,

            valorUnitario: Number(item.valor_unitario) || 0,
            valorTotal: Number(item.valor_total) || 0
          };
        })
        .filter(item => item.pendente > 0)
        .sort((a, b) => {
          const nomeCompare = collator.compare(
            a.nomeInsumo,
            b.nomeInsumo
          );

          if (nomeCompare !== 0) return nomeCompare;

          return String(b.dataCompra || '').localeCompare(
            String(a.dataCompra || '')
          );
        });

      setComprasPendentes(pendentes);

    } catch (err) {
      console.error('Erro ao buscar compras pendentes:', err);

      toast({
        title: 'Erro ao carregar compras',
        description:
          err.message ||
          'Não foi possível consultar as compras pendentes.',
        variant: 'destructive'
      });

    } finally {
      setLoadingCompras(false);
    }
  }, [user, toast]);

  useEffect(() => {
    fetchComprasPendentes();
  }, [fetchComprasPendentes]);

  const abrirRecebimento = item => {
    setItemSelecionado(item);
    setQuantidadeRecebida('');
    setDataRecebimento(hojeLocal());
    setObservacoesRecebimento('');
    setModalAberto(true);
  };

  const fecharRecebimento = () => {
    if (salvandoRecebimento) return;

    setModalAberto(false);
    setItemSelecionado(null);
    setQuantidadeRecebida('');
    setDataRecebimento(hojeLocal());
    setObservacoesRecebimento('');
  };

  const registrarRecebimento = async event => {
    event.preventDefault();

    if (!user || !itemSelecionado) return;

    const quantidade = Number(
      String(quantidadeRecebida).replace(',', '.')
    );

    if (!Number.isFinite(quantidade) || quantidade <= 0) {
      toast({
        title: 'Quantidade inválida',
        description: 'Informe uma quantidade maior que zero.',
        variant: 'destructive'
      });
      return;
    }

    if (quantidade > itemSelecionado.pendente + 0.000001) {
      toast({
        title: 'Quantidade maior que o pendente',
        description:
          `Você pode registrar no máximo ${qty(itemSelecionado.pendente)} ${itemSelecionado.unidade}.`,
        variant: 'destructive'
      });
      return;
    }

    if (!dataRecebimento) {
      toast({
        title: 'Data obrigatória',
        description: 'Informe a data em que o material foi recebido.',
        variant: 'destructive'
      });
      return;
    }

    setSalvandoRecebimento(true);

    try {
      const { error: insertError } = await supabase
        .from('lm_compras_recebimentos')
        .insert({
          compra_id: itemSelecionado.compra_id,
          compra_item_id: itemSelecionado.id,
          user_id: user.id,
          quantidade_recebida: quantidade,
          data_recebimento: dataRecebimento,
          observacoes: observacoesRecebimento.trim() || null
        });

      if (insertError) throw insertError;

      toast({
        title: 'Recebimento registrado',
        description:
          `${qty(quantidade)} ${itemSelecionado.unidade} de ${itemSelecionado.nomeInsumo} adicionados ao estoque.`
      });

      setModalAberto(false);
      setItemSelecionado(null);

      await Promise.all([
        fetchComprasPendentes(),
        refresh()
      ]);

    } catch (err) {
      console.error('Erro ao registrar recebimento:', err);

      toast({
        title: 'Erro ao registrar entrada',
        description:
          err.message ||
          'Não foi possível registrar o recebimento.',
        variant: 'destructive'
      });

    } finally {
      setSalvandoRecebimento(false);
    }
  };

  const exportData = () => {
    if (!filtered.length) return;

    const rows = filtered.map(item => ({
      'INSUMO': item.nomeInsumo || item.tipo_folha,
      'UNIDADE': item.unidade || 'unidade',
      'ESTOQUE INICIAL': item.baseline,
      'REPOSIÇÕES ANTIGAS': item.reposicoes,
      'COMPRAS RECEBIDAS': item.comprasRecebidas,
      'ENTRADAS MANUAIS': item.entradas,
      'CONSUMO EM SERVIÇOS': item.folhasGastas,
      'SAÍDAS MANUAIS': item.saidas,
      'PERDAS': item.perdas,
      'ESTOQUE ATUAL': item.estoqueAtual
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      'Controle de Estoque'
    );

    XLSX.writeFile(
      workbook,
      `Controle_Estoque_LM_${format(new Date(), 'dd_MM_yyyy')}.xlsx`
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="dark-lm-impressoes space-y-5 py-5"
    >
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card/70 p-5 md:flex-row md:items-center">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[.2em] text-cyan-400">
            Estoque
          </p>

          <h1 className="mt-1 flex items-center gap-3 text-2xl font-bold sm:text-3xl">
            <PackageSearch className="h-7 w-7 text-cyan-400" />
            Controle de Estoque
          </h1>

          <p className="mt-1 text-sm text-muted-foreground">
            Acompanhe entradas, consumo, saídas, perdas e saldo atual.
          </p>

          <p className="mt-1 text-xs text-muted-foreground">
            {lastUpdate
              ? `Atualizado às ${format(lastUpdate, 'HH:mm:ss')}`
              : 'Aguardando atualização'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              refresh();
              fetchComprasPendentes();
            }}
            disabled={loading || loadingCompras}
          >
            <RefreshCw
              className={cn(
                'mr-2 h-4 w-4',
                (loading || loadingCompras) && 'animate-spin'
              )}
            />
            Atualizar
          </Button>

          <Button onClick={exportData} disabled={!filtered.length}>
            <Download className="mr-2 h-4 w-4" />
            Exportar Excel
          </Button>
        </div>
      </div>

      {error && (
        <Card className="border-red-500/30 bg-red-500/5">
          <CardContent className="p-4 text-sm text-red-400">
            {error}
          </CardContent>
        </Card>
      )}

      {/* COMPRAS PENDENTES DE RECEBIMENTO */}
      <Card className="overflow-hidden border-amber-500/30 bg-card">
        <CardHeader className="border-b border-border bg-amber-500/5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg text-amber-400">
                <Truck className="h-5 w-5" />
                Compras Pendentes de Recebimento
              </CardTitle>

              <CardDescription className="mt-1">
                Registre somente os materiais que já chegaram.
                O estoque é atualizado após o recebimento.
              </CardDescription>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={fetchComprasPendentes}
              disabled={loadingCompras}
            >
              <RefreshCw
                className={cn(
                  'mr-2 h-4 w-4',
                  loadingCompras && 'animate-spin'
                )}
              />
              Atualizar compras
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loadingCompras ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              Consultando compras...
            </div>
          ) : comprasPendentes.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
              <PackageCheck className="h-9 w-9 text-emerald-400" />

              <p className="font-semibold">
                Nenhuma compra pendente
              </p>

              <p className="text-sm text-muted-foreground">
                Quando houver compras cadastradas com materiais ainda não recebidos,
                elas aparecerão aqui.
              </p>
            </div>
          ) : (
            <ScrollArea className="max-h-[460px]">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead className="min-w-[180px]">
                        Material
                      </TableHead>

                      <TableHead className="min-w-[130px]">
                        Compra
                      </TableHead>

                      <TableHead className="text-center">
                        Comprado
                      </TableHead>

                      <TableHead className="text-center">
                        Recebido
                      </TableHead>

                      <TableHead className="text-center">
                        Pendente
                      </TableHead>

                      <TableHead className="text-right">
                        Ação
                      </TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {comprasPendentes.map(item => (
                      <TableRow
                        key={item.id}
                        className="hover:bg-amber-500/5"
                      >
                        <TableCell>
                          <span className="font-semibold">
                            {item.nomeInsumo}
                          </span>

                          <p className="text-xs text-muted-foreground">
                            {item.unidade}
                          </p>
                        </TableCell>

                        <TableCell>
                          <p className="max-w-[180px] truncate text-sm">
                            {item.descricaoCompra}
                          </p>

                          <p className="text-xs text-muted-foreground">
                            {item.dataCompra
                              ? format(
                                  new Date(`${item.dataCompra}T12:00:00`),
                                  'dd/MM/yyyy'
                                )
                              : 'Data não informada'}
                          </p>
                        </TableCell>

                        <TableCell className="text-center">
                          {qty(item.comprado)}
                        </TableCell>

                        <TableCell className="text-center text-emerald-400">
                          {qty(item.recebido)}
                        </TableCell>

                        <TableCell className="text-center font-bold text-amber-400">
                          {qty(item.pendente)}
                        </TableCell>

                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            onClick={() => abrirRecebimento(item)}
                            className="bg-amber-500 text-slate-950 hover:bg-amber-400"
                          >
                            <PackageCheck className="mr-1 h-4 w-4" />
                            Registrar Entrada
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </ScrollArea>
          )}
        </CardContent>
      </Card>

      {/* BUSCA DO ESTOQUE */}
      <Card className="border-border bg-card/80">
        <CardContent className="p-4">
          <div className="relative w-full max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

            <Input
              value={searchTerm}
              onChange={event => setSearchTerm(event.target.value)}
              placeholder="Buscar por insumo ou unidade..."
              className="h-11 bg-input pl-9"
            />
          </div>

          <p className="mt-2 text-xs text-muted-foreground">
            {filtered.length} material(is)
          </p>
        </CardContent>
      </Card>

      {/* CARDS E RESUMO DO ESTOQUE */}
      {loading && !items.length ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="mb-3 h-8 w-8 animate-spin text-cyan-400" />
          Calculando estoque...
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map(item => (
              <EstoqueAtualCard
                key={item.insumo_id || item.tipo_folha}
                item={item}
              />
            ))}

            {!filtered.length && (
              <div className="col-span-full py-10 text-center text-muted-foreground">
                Nenhum insumo encontrado.
              </div>
            )}
          </div>

          <Card className="overflow-hidden border-border bg-card">
            <CardHeader className="border-b border-border bg-muted/20">
              <CardTitle className="text-lg text-cyan-400">
                Resumo do estoque
              </CardTitle>

              <CardDescription>
                Entradas e saídas detalhadas por material.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-0">
              <ScrollArea className="h-[480px]">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="sticky top-0 z-10 bg-muted/80 backdrop-blur">
                      <TableRow>
                        <TableHead className="min-w-[200px]">
                          Insumo
                        </TableHead>

                        <TableHead className="text-center">
                          Base
                        </TableHead>

                        <TableHead className="text-center">
                          Reposições antigas
                        </TableHead>

                        <TableHead className="text-center">
                          Compras recebidas
                        </TableHead>

                        <TableHead className="text-center">
                          Entradas
                        </TableHead>

                        <TableHead className="text-center">
                          Consumo
                        </TableHead>

                        <TableHead className="text-center">
                          Saídas
                        </TableHead>

                        <TableHead className="text-center">
                          Perdas
                        </TableHead>

                        <TableHead className="text-right">
                          Atual
                        </TableHead>
                      </TableRow>
                    </TableHeader>

                    <TableBody>
                      {filtered.length ? (
                        filtered.map(item => (
                          <TableRow
                            key={item.insumo_id || item.tipo_folha}
                            className="hover:bg-cyan-500/5"
                          >
                            <TableCell>
                              <span className="font-medium">
                                {item.nomeInsumo || item.tipo_folha}
                              </span>

                              <div className="text-xs text-muted-foreground">
                                {item.unidade || 'unidade'}
                              </div>
                            </TableCell>

                            <TableCell className="text-center">
                              {qty(item.baseline)}
                            </TableCell>

                            <TableCell className="text-center text-emerald-400">
                              +{qty(item.reposicoes)}
                            </TableCell>

                            <TableCell className="text-center text-emerald-400">
                              +{qty(item.comprasRecebidas)}
                            </TableCell>

                            <TableCell className="text-center text-emerald-400">
                              +{qty(item.entradas)}
                            </TableCell>

                            <TableCell className="text-center text-red-400">
                              -{qty(item.folhasGastas)}
                            </TableCell>

                            <TableCell className="text-center text-red-400">
                              -{qty(item.saidas)}
                            </TableCell>

                            <TableCell className="text-center text-red-400">
                              -{qty(item.perdas)}
                            </TableCell>

                            <TableCell
                              className={cn(
                                'text-right font-bold',
                                item.estoqueAtual < 0
                                  ? 'text-red-400'
                                  : item.estoqueAtual === 0
                                    ? 'text-amber-400'
                                    : 'text-cyan-300'
                              )}
                            >
                              {qty(item.estoqueAtual)}
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell
                            colSpan={9}
                            className="py-10 text-center text-muted-foreground"
                          >
                            Nenhum material encontrado.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </ScrollArea>
            </CardContent>
          </Card>
        </>
      )}

      {/* MODAL DE RECEBIMENTO */}
      <Dialog
        open={modalAberto}
        onOpenChange={open => {
          if (!open) fecharRecebimento();
        }}
      >
        <DialogContent
          className="max-h-[90dvh] overflow-y-auto border-border bg-card sm:max-w-lg"
          onInteractOutside={event => {
            if (salvandoRecebimento) event.preventDefault();
          }}
          onEscapeKeyDown={event => {
            if (salvandoRecebimento) event.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-400">
              <PackageCheck className="h-5 w-5" />
              Registrar Entrada de Material
            </DialogTitle>

            <DialogDescription>
              Informe quanto chegou fisicamente. O estoque será atualizado
              após a confirmação.
            </DialogDescription>
          </DialogHeader>

          {itemSelecionado && (
            <form
              onSubmit={registrarRecebimento}
              className="space-y-5"
            >
              <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                <div>
                  <p className="text-xs text-muted-foreground">
                    MATERIAL
                  </p>

                  <p className="font-bold">
                    {itemSelecionado.nomeInsumo}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 border-t border-border pt-3">
                  <div>
                    <p className="text-xs text-muted-foreground">
                      Comprado
                    </p>

                    <p className="font-semibold">
                      {qty(itemSelecionado.comprado)}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-muted-foreground">
                      Recebido
                    </p>

                    <p className="font-semibold text-emerald-400">
                      {qty(itemSelecionado.recebido)}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-muted-foreground">
                      Pendente
                    </p>

                    <p className="font-bold text-amber-400">
                      {qty(itemSelecionado.pendente)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="quantidade-recebida">
                  Quantidade que chegou ({itemSelecionado.unidade})
                </Label>

                <Input
                  id="quantidade-recebida"
                  type="number"
                  min="0.001"
                  max={itemSelecionado.pendente}
                  step="0.001"
                  value={quantidadeRecebida}
                  onChange={event =>
                    setQuantidadeRecebida(event.target.value)
                  }
                  placeholder="Ex.: 30"
                  className="h-11 bg-input"
                  required
                  autoFocus
                />

                <p className="text-xs text-muted-foreground">
                  Máximo permitido nesta entrada: {qty(itemSelecionado.pendente)} {itemSelecionado.unidade}.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="data-recebimento">
                  Data do recebimento
                </Label>

                <div className="relative">
                  <CalendarDays className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

                  <Input
                    id="data-recebimento"
                    type="date"
                    value={dataRecebimento}
                    onChange={event =>
                      setDataRecebimento(event.target.value)
                    }
                    className="h-11 bg-input pl-9"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="observacoes-recebimento">
                  Observações (opcional)
                </Label>

                <Input
                  id="observacoes-recebimento"
                  value={observacoesRecebimento}
                  onChange={event =>
                    setObservacoesRecebimento(event.target.value)
                  }
                  placeholder="Ex.: Recebimento parcial da entrega."
                  className="h-11 bg-input"
                />
              </div>

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={fecharRecebimento}
                  disabled={salvandoRecebimento}
                >
                  Cancelar
                </Button>

                <Button
                  type="submit"
                  disabled={salvandoRecebimento}
                  className="bg-amber-500 text-slate-950 hover:bg-amber-400"
                >
                  {salvandoRecebimento ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Registrando...
                    </>
                  ) : (
                    <>
                      <PackageCheck className="mr-2 h-4 w-4" />
                      Confirmar Entrada
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}

