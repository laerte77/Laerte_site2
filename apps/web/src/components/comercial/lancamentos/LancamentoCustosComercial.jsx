
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Wallet, Plus, RefreshCw, Loader2, Pencil, Trash2, CheckCircle, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/components/ui/use-toast';
import { supabase } from '@/lib/customSupabaseClient';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import ModalComercialPadrao from '../ModalComercialPadrao';

const GREEN = 'hsl(var(--neon-comercial))';
const FORM_ID = 'form-lancamento-custos';
const CATEGORIAS = ['Mercadoria para revenda', 'Matéria-prima', 'Embalagem', 'Insumo', 'Outros'];
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const money = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = v => v ? new Date(`${v}T12:00:00`).toLocaleDateString('pt-BR') : '—';
const inicial = () => ({ data: hoje(), produto_id: '', fornecedor_id: '', categoria: CATEGORIAS[0], quantidade: '1', valor_total: '', forma_pagamento: '', status: 'pendente', observacoes: '' });

export default function LancamentoCustosComercial() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [form, setForm] = useState(inicial);
  const [produtos, setProdutos] = useState([]);
  const [fornecedores, setFornecedores] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState(null);

  const alterar = (k, v) => setForm(old => ({ ...old, [k]: v }));
  const quantidade = Number(String(form.quantidade).replace(',', '.')) || 0;
  const valor = Number(String(form.valor_total).replace(',', '.')) || 0;
  const unitario = quantidade > 0 && valor > 0 ? valor / quantidade : 0;

  const totais = useMemo(() => rows.filter(r => r.status !== 'cancelado').reduce((a, r) => ({
    total: a.total + Number(r.valor_total || 0),
    pago: a.pago + (r.status === 'pago' ? Number(r.valor_total || 0) : 0),
    pendente: a.pendente + (r.status === 'pendente' ? Number(r.valor_total || 0) : 0)
  }), { total: 0, pago: 0, pendente: 0 }), [rows]);

  const carregar = useCallback(async () => {
    if (!user) {
      setProdutos([]);
      setFornecedores([]);
      setRows([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const [p, f, r] = await Promise.all([
      supabase.from('comercial_produtos').select('id,nome,codigo,unidade,ativo').eq('user_id', user.id).order('nome'),
      supabase.from('comercial_fornecedores').select('id,nome').eq('user_id', user.id).eq('ativo', true).order('nome'),
      supabase.from('comercial_compras_custos').select('*').eq('user_id', user.id).order('data_compra', { ascending: false }).order('created_at', { ascending: false }).limit(500)
    ]);

    const error = p.error || f.error || r.error;
    if (error) toast({ title: 'Erro ao carregar custos', description: error.message, variant: 'destructive' });

    setProdutos(p.data || []);
    setFornecedores(f.data || []);
    setRows(r.data || []);
    setLoading(false);
  }, [user, toast]);

  useEffect(() => { carregar(); }, [carregar]);

  const abrir = () => {
    setEditId(null);
    setForm(inicial());
    setModalOpen(true);
  };

  const editar = r => {
    setEditId(r.id);
    setForm({
      data: r.data_compra || hoje(),
      produto_id: r.produto_id || '',
      fornecedor_id: r.fornecedor_id || '',
      categoria: r.categoria || CATEGORIAS[0],
      quantidade: String(r.quantidade ?? 1),
      valor_total: String(r.valor_total ?? ''),
      forma_pagamento: r.forma_pagamento || '',
      status: r.status || 'pendente',
      observacoes: r.observacoes || ''
    });
    setModalOpen(true);
  };

  const fechar = () => {
    if (saving || deleting) return;
    setModalOpen(false);
    setEditId(null);
    setForm(inicial());
  };

  const salvar = async e => {
    e.preventDefault();
    if (!user || saving) return;

    if (!form.data || !form.produto_id || !CATEGORIAS.includes(form.categoria) || !(quantidade > 0) || !(valor > 0) || !['pago', 'pendente', 'cancelado'].includes(form.status)) {
      toast({ title: 'Confira os campos', description: 'Informe data, produto, categoria, quantidade e valor total válidos.', variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        data_compra: form.data,
        produto_id: form.produto_id,
        fornecedor_id: form.fornecedor_id || null,
        categoria: form.categoria,
        quantidade: Number(quantidade.toFixed(3)),
        valor_total: Number(valor.toFixed(2)),
        forma_pagamento: form.forma_pagamento || null,
        status: form.status,
        observacoes: form.observacoes.trim() || null
      };

      const result = editId
        ? await supabase.from('comercial_compras_custos').update(payload).eq('id', editId).eq('user_id', user.id)
        : await supabase.from('comercial_compras_custos').insert({ ...payload, user_id: user.id });

      if (result.error) throw result.error;

      toast({ title: editId ? 'Compra atualizada' : 'Compra registrada', description: 'O custo unitário foi calculado e salvo.' });
      setModalOpen(false);
      setEditId(null);
      setForm(inicial());
      await carregar();
    } catch (error) {
      toast({ title: 'Erro ao salvar compra', description: error.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const alterarStatus = async (r, status) => {
    if (!user) return;
    const { error } = await supabase.from('comercial_compras_custos').update({ status }).eq('id', r.id).eq('user_id', user.id);
    if (error) toast({ title: 'Não foi possível atualizar', description: error.message, variant: 'destructive' });
    else {
      toast({ title: 'Situação atualizada' });
      await carregar();
    }
  };

  const excluir = async r => {
    if (!user || !window.confirm('Deseja excluir esta compra? Esta ação não poderá ser desfeita.')) return;

    setDeleting(true);
    const { error } = await supabase.from('comercial_compras_custos').delete().eq('id', r.id).eq('user_id', user.id);

    if (error) {
      toast({ title: 'Erro ao excluir', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Compra excluída' });
      if (editId === r.id) {
        setModalOpen(false);
        setEditId(null);
        setForm(inicial());
      }
      await carregar();
    }
    setDeleting(false);
  };

  const nomeProduto = id => {
    const p = produtos.find(x => x.id === id);
    return p ? `${p.nome}${p.codigo ? ` - ${p.codigo}` : ''}` : 'Produto não encontrado';
  };

  const nomeFornecedor = id => fornecedores.find(x => x.id === id)?.nome || '—';
  const statusNome = s => s === 'pago' ? 'Pago' : s === 'cancelado' ? 'Cancelado' : 'Pendente';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/70 p-5">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border p-3" style={{ borderColor: 'hsl(var(--neon-comercial)/.3)', color: GREEN }}><Wallet /></div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: GREEN }}>Lançamentos</p>
            <h1 className="text-2xl font-bold text-white">Custos</h1>
            <p className="text-sm text-muted-foreground">Registre compras e acompanhe o custo unitário dos produtos.</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={carregar} disabled={loading}><RefreshCw className="mr-2 h-4 w-4" />Atualizar</Button>
          <Button onClick={abrir} disabled={!produtos.some(p => p.ativo !== false)} className="font-bold text-black" style={{ background: GREEN }}><Plus className="mr-2 h-4 w-4" />Nova compra</Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="border-border bg-card"><CardContent className="p-4"><p className="text-xs text-muted-foreground">Total registrado</p><p className="mt-2 text-xl font-bold" style={{ color: GREEN }}>{money(totais.total)}</p></CardContent></Card>
        <Card className="border-border bg-card"><CardContent className="p-4"><p className="text-xs text-muted-foreground">Total pago</p><p className="mt-2 text-xl font-bold text-emerald-400">{money(totais.pago)}</p></CardContent></Card>
        <Card className="border-border bg-card"><CardContent className="p-4"><p className="text-xs text-muted-foreground">Total pendente</p><p className="mt-2 text-xl font-bold text-amber-400">{money(totais.pendente)}</p></CardContent></Card>
      </div>

      <ModalComercialPadrao
        open={modalOpen}
        onClose={fechar}
        title={editId ? 'Editar compra' : 'Nova compra'}
        description="Registre a aquisição do produto. Este lançamento não movimenta o estoque."
        icon={Wallet}
        footer={
          <>
            <Button type="button" variant="outline" onClick={fechar} disabled={saving || deleting}>Cancelar</Button>
            <Button type="submit" form={FORM_ID} disabled={saving || deleting || !produtos.length} className="font-bold text-black" style={{ background: GREEN }}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : editId ? <Pencil className="mr-2 h-4 w-4" /> : <Plus className="mr-2 h-4 w-4" />}
              {editId ? 'Salvar alterações' : 'Salvar compra'}
            </Button>
          </>
        }
      >
        <form id={FORM_ID} onSubmit={salvar} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label>Data da compra *</Label><Input type="date" required value={form.data} onChange={e => alterar('data', e.target.value)} /></div>

          <div className="space-y-2">
            <Label>Produto *</Label>
            <select required value={form.produto_id} onChange={e => alterar('produto_id', e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white">
              <option value="">Selecione o produto</option>
              {produtos.filter(p => p.ativo !== false || p.id === form.produto_id).map(p => <option key={p.id} value={p.id}>{p.nome}{p.codigo ? ` - ${p.codigo}` : ''}</option>)}
            </select>
            {!produtos.some(p => p.ativo !== false) && <p className="text-xs text-amber-400">Cadastre ou ative um produto antes de registrar uma compra.</p>}
          </div>

          <div className="space-y-2"><Label>Fornecedor</Label><select value={form.fornecedor_id} onChange={e => alterar('fornecedor_id', e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white"><option value="">Sem fornecedor</option>{fornecedores.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></div>

          <div className="space-y-2"><Label>Categoria do custo *</Label><select required value={form.categoria} onChange={e => alterar('categoria', e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white">{CATEGORIAS.map(c => <option key={c}>{c}</option>)}</select></div>

          <div className="space-y-2"><Label>Quantidade *</Label><Input required type="number" min="0.001" step="0.001" value={form.quantidade} onChange={e => alterar('quantidade', e.target.value)} /></div>

          <div className="space-y-2"><Label>Valor total da compra (R$) *</Label><Input required type="number" min="0.01" step="0.01" value={form.valor_total} onChange={e => alterar('valor_total', e.target.value)} placeholder="0,00" /></div>

          <div className="space-y-2"><Label>Forma de pagamento</Label><select value={form.forma_pagamento} onChange={e => alterar('forma_pagamento', e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white"><option value="">Selecione</option>{['PIX', 'Dinheiro', 'Cartão de crédito', 'Cartão de débito', 'Transferência', 'Boleto', 'Outro'].map(x => <option key={x}>{x}</option>)}</select></div>

          <div className="space-y-2"><Label>Situação</Label><select value={form.status} onChange={e => alterar('status', e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white"><option value="pago">Pago</option><option value="pendente">Pendente</option><option value="cancelado">Cancelado</option></select></div>

          <div className="space-y-2 sm:col-span-2"><Label>Observações</Label><Textarea rows={3} value={form.observacoes} onChange={e => alterar('observacoes', e.target.value)} placeholder="Informações adicionais..." /></div>

          <div className="rounded-xl border border-[hsl(var(--neon-comercial)/.3)] bg-[hsl(var(--neon-comercial)/.06)] p-4 sm:col-span-2">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><p className="text-sm text-gray-400">Valor total</p><p className="text-xl font-bold" style={{ color: GREEN }}>{money(valor)}</p></div>
              <div><p className="text-sm text-gray-400">Custo unitário calculado</p><p className="text-xl font-bold text-emerald-400">{money(unitario)}</p></div>
            </div>
            <p className={`mt-2 text-xs font-semibold ${form.status === 'pago' ? 'text-emerald-400' : form.status === 'cancelado' ? 'text-red-400' : 'text-amber-400'}`}>Situação: {statusNome(form.status)}</p>
          </div>
        </form>
      </ModalComercialPadrao>

      <Card className="border-border bg-card">
        <CardHeader><CardTitle style={{ color: GREEN }}>Histórico de compras</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[1150px] text-sm">
            <thead><tr className="border-y border-border bg-muted/30 text-left text-muted-foreground">
              <th className="p-3">Data</th><th className="p-3">Produto</th><th className="p-3">Fornecedor</th><th className="p-3">Categoria</th><th className="p-3 text-right">Qtd.</th><th className="p-3 text-right">Valor total</th><th className="p-3 text-right">Custo unit.</th><th className="p-3">Situação</th><th className="p-3 text-right">Ações</th>
            </tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={9} className="p-8 text-center"><Loader2 className="mx-auto animate-spin" /></td></tr> :
                rows.length ? rows.map(r => (
                  <tr key={r.id} className={`border-b border-border ${r.status === 'cancelado' ? 'opacity-60' : ''}`}>
                    <td className="p-3">{dataBR(r.data_compra)}</td>
                    <td className="p-3">{nomeProduto(r.produto_id)}</td>
                    <td className="p-3">{nomeFornecedor(r.fornecedor_id)}</td>
                    <td className="p-3">{r.categoria}</td>
                    <td className="p-3 text-right">{Number(r.quantidade).toLocaleString('pt-BR')}</td>
                    <td className="p-3 text-right font-semibold">{money(r.valor_total)}</td>
                    <td className="p-3 text-right font-semibold text-emerald-400">{money(r.custo_unitario)}</td>
                    <td className={`p-3 font-semibold ${r.status === 'pago' ? 'text-emerald-400' : r.status === 'cancelado' ? 'text-red-400' : 'text-amber-400'}`}>{statusNome(r.status)}</td>
                    <td className="p-3 text-right whitespace-nowrap">
                      <Button size="sm" variant="ghost" onClick={() => editar(r)} disabled={saving || deleting} className="text-emerald-400"><Pencil className="mr-1 h-4 w-4" />Editar</Button>
                      <Button size="sm" variant="ghost" onClick={() => excluir(r)} disabled={deleting} className="text-red-400"><Trash2 className="mr-1 h-4 w-4" />Excluir</Button>
                      {r.status === 'pendente' && <>
                        <Button size="icon" variant="ghost" title="Marcar como pago" onClick={() => alterarStatus(r, 'pago')} className="text-emerald-400"><CheckCircle className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" title="Cancelar compra" onClick={() => { if (window.confirm('Cancelar esta compra?')) alterarStatus(r, 'cancelado'); }} className="text-red-400"><XCircle className="h-4 w-4" /></Button>
                      </>}
                    </td>
                  </tr>
                )) : <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">Nenhuma compra registrada.</td></tr>}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
