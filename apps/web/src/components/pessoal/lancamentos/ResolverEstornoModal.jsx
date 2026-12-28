
import React,{useEffect,useState,useCallback}from'react';
import{RotateCcw,History,Loader2}from'lucide-react';
import supabase from'@/lib/customSupabaseClient';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Label}from'@/components/ui/label';
import{Badge}from'@/components/ui/badge';
import{Select,SelectContent,SelectItem,SelectTrigger,SelectValue}from'@/components/ui/select';
import{useToast}from'@/components/ui/use-toast';
import ModalLancamentoPadrao from'@/components/ModalLancamentoPadrao';

const TZ='America/Sao_Paulo';
const cents=v=>Math.round((Number(v)||0)*100);
const money=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format((Number(v)||0));
const dateBR=v=>v?new Date(`${v}T12:00:00`).toLocaleDateString('pt-BR',{timeZone:TZ}):'—';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ}).format(new Date());

export default function ResolverEstornoModal({open,onClose,estorno,onSuccess,userId,cartaoNome='Cartão'}){
 const{toast}=useToast();
 const[loading,setLoading]=useState(false);
 const[saving,setSaving]=useState(false);
 const[historico,setHistorico]=useState([]);
 const[faturas,setFaturas]=useState([]);
 const[tipo,setTipo]=useState('reembolso');
 const[valor,setValor]=useState('');
 const[data,setData]=useState(today());
 const[faturaId,setFaturaId]=useState('');
 const[observacao,setObservacao]=useState('');

 const totalResolvido=historico.reduce((s,r)=>s+cents(r.valor),0);
 const valorCompra=cents(estorno?.valor_compra);
 const saldo=Math.max(0,valorCompra-totalResolvido);

 const carregar=useCallback(async()=>{
  if(!open||!estorno?.id||!userId)return;
  setLoading(true);
  try{
   const[a,b]=await Promise.all([
    supabase.from('pessoal_cartao_estorno_resolucoes')
     .select('id,tipo,valor,data_resolucao,fatura_id,observacao')
     .eq('estorno_id',estorno.id).eq('user_id',userId)
     .order('data_resolucao',{ascending:false}),
    supabase.from('pessoal_faturas')
     .select('id,mes,ano,valor_total,status')
     .eq('user_id',userId).eq('cartao_id',estorno.cartao_id)
     .order('ano',{ascending:false}).order('mes',{ascending:false})
   ]);
   if(a.error)throw a.error;
   if(b.error)throw b.error;
   setHistorico(a.data||[]);
   setFaturas(b.data||[]);
  }catch(e){
   toast({title:'Erro ao carregar estorno',description:e.message||'Não foi possível consultar os dados.',variant:'destructive'});
  }finally{setLoading(false);}
 },[open,estorno?.id,estorno?.cartao_id,userId,toast]);

 useEffect(()=>{carregar();},[carregar]);

 useEffect(()=>{
  if(!open)return;
  setTipo('reembolso');
  setValor('');
  setData(today());
  setFaturaId('');
  setObservacao('');
 },[open,estorno?.id]);

 const registrar=async e=>{
  e.preventDefault();
  if(saving)return;
  const valorCentavos=cents(String(valor).replace(',','.'));
  if(valorCentavos<=0){
   toast({title:'Valor inválido',description:'Informe um valor maior que zero.',variant:'destructive'});
   return;
  }
  if(valorCentavos>saldo){
   toast({title:'Valor acima do saldo',description:`O saldo disponível é ${money(saldo/100)}.`,variant:'destructive'});
   return;
  }
  if(!data){
   toast({title:'Data obrigatória',description:'Informe a data da resolução.',variant:'destructive'});
   return;
  }
  if(tipo==='credito'&&!faturaId){
   toast({title:'Fatura obrigatória',description:'Selecione a fatura que receberá o crédito.',variant:'destructive'});
   return;
  }
  setSaving(true);
  try{
   const{error}=await supabase.rpc('registrar_resolucao_estorno_cartao',{
    p_estorno_id:estorno.id,
    p_tipo:tipo,
    p_valor:valorCentavos/100,
    p_data_resolucao:data,
    p_fatura_id:tipo==='credito'?faturaId:null,
    p_observacao:observacao.trim()||null
   });
   if(error)throw error;
   toast({title:'Resolução registrada',description:'A resolução do estorno foi salva e os saldos foram recalculados.'});
   setValor('');
   setObservacao('');
   setFaturaId('');
   await carregar();
   if(onSuccess)await onSuccess();
  }catch(e){
   toast({title:'Não foi possível registrar',description:e.message||'Verifique os dados e tente novamente.',variant:'destructive'});
  }finally{setSaving(false);}
 };

 const status=estorno?.status||'aguardando_resolucao';
 const statusLabel={aguardando_resolucao:'AGUARDANDO RESOLUÇÃO',parcial:'PARCIAL',resolvido:'RESOLVIDO'};

 return(
  <ModalLancamentoPadrao
   open={open}
   onClose={saving?()=>{}:onClose}
   title="Resolver estorno"
   description="Registre como o valor da compra estornada foi recuperado ou classificado."
   icon={RotateCcw}
   theme="red"
   footer={<>
    <Button type="button" variant="outline" onClick={onClose} disabled={saving} className="h-11 rounded-xl">Fechar</Button>
    <Button type="submit" form="form-resolver-estorno" disabled={saving||loading||saldo<=0} className="h-11 rounded-xl bg-red-500 px-6 text-white hover:bg-red-600">
     {saving?<><Loader2 className="mr-2 h-4 w-4 animate-spin"/>Salvando...</>:'Registrar resolução'}
    </Button>
   </>}
  >
   {!estorno?null:<div className="space-y-5">
    <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
     <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="font-semibold">{estorno.descricao_historica}</span>
      <Badge variant="outline">{statusLabel[status]||status}</Badge>
     </div>
     <p className="text-sm text-muted-foreground">{cartaoNome} • Estorno em {dateBR(estorno.data_estorno)}</p>
     <div className="grid grid-cols-3 gap-2">
      <div><p className="text-xs text-muted-foreground">Valor original</p><p className="font-semibold">{money(valorCompra/100)}</p></div>
      <div><p className="text-xs text-muted-foreground">Resolvido</p><p className="font-semibold text-emerald-500">{money(totalResolvido/100)}</p></div>
      <div><p className="text-xs text-muted-foreground">Pendente</p><p className="font-semibold text-amber-500">{money(saldo/100)}</p></div>
     </div>
    </div>

    {loading?<div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin"/>Carregando histórico...</div>:<>
     <form id="form-resolver-estorno" onSubmit={registrar} className="space-y-4">
      <div className="space-y-2">
       <Label>Tipo de resolução</Label>
       <Select value={tipo} onValueChange={setTipo}>
        <SelectTrigger className="h-11 rounded-xl bg-input"><SelectValue/></SelectTrigger>
        <SelectContent className="dark-pessoal border-border bg-card">
         <SelectItem value="reembolso">Reembolso recebido</SelectItem>
         <SelectItem value="credito">Crédito na fatura</SelectItem>
         <SelectItem value="nao_recuperado">Valor não recuperado</SelectItem>
        </SelectContent>
       </Select>
      </div>

      <div className="space-y-2">
       <Label>Valor da resolução</Label>
       <Input type="number" min="0.01" max={(saldo/100).toFixed(2)} step="0.01" value={valor} onChange={e=>setValor(e.target.value)} placeholder="0,00" required className="h-11 rounded-xl bg-input"/>
       <p className="text-xs text-muted-foreground">Disponível para resolução: {money(saldo/100)}</p>
      </div>

      {tipo==='credito'&&<div className="space-y-2">
       <Label>Fatura que receberá o crédito</Label>
       <Select value={faturaId} onValueChange={setFaturaId}>
        <SelectTrigger className="h-11 rounded-xl bg-input"><SelectValue placeholder="Selecione a fatura"/></SelectTrigger>
        <SelectContent className="dark-pessoal border-border bg-card">
         {faturas.map(f=><SelectItem key={f.id} value={f.id}>
          {String(f.mes).padStart(2,'0')}/{f.ano} • {money(f.valor_total)} • {f.status}
         </SelectItem>)}
        </SelectContent>
       </Select>
      </div>}

      <div className="space-y-2">
       <Label>Data da resolução</Label>
       <Input type="date" value={data} onChange={e=>setData(e.target.value)} required className="h-11 rounded-xl bg-input"/>
      </div>

      <div className="space-y-2">
       <Label>Observação (opcional)</Label>
       <Input value={observacao} onChange={e=>setObservacao(e.target.value)} maxLength={500} placeholder="Detalhes da resolução" className="h-11 rounded-xl bg-input"/>
      </div>
     </form>

     <div className="space-y-3 border-t border-border pt-4">
      <div className="flex items-center gap-2 font-semibold"><History className="h-4 w-4"/>Histórico de resoluções</div>
      {!historico.length?<p className="text-sm text-muted-foreground">Nenhuma resolução registrada.</p>:historico.map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
       <div><p className="font-medium">{r.tipo==='reembolso'?'Reembolso':r.tipo==='credito'?'Crédito na fatura':'Não recuperado'}</p><p className="text-xs text-muted-foreground">{dateBR(r.data_resolucao)}{r.observacao?` • ${r.observacao}`:''}</p></div>
       <span className="font-semibold">{money(r.valor)}</span>
      </div>)}
     </div>
    </>}
   </div>}
  </ModalLancamentoPadrao>
 );
}
