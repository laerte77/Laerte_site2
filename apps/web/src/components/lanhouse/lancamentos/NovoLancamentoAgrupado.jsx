import React,{useMemo,useState}from'react';
import{Plus,Trash2,Loader2,Receipt}from'lucide-react';
import{supabase}from'@/lib/customSupabaseClient';
import{useAuth}from'@/contexts/SupabaseAuthContext';
import{useServiceCache}from'@/hooks/useServiceCache';
import{useEstoqueCalculation}from'@/hooks/useEstoqueCalculation';
import{getAccessibleDataQuery}from'@/lib/dataAccessUtils';
import{resolverCustoUnitarioMaterial}from'@/lib/lmCustosMateriais';
import FolhasTable from'@/components/lanhouse/FolhasTable';
import ModalLancamentoPadrao from'@/components/ModalLancamentoPadrao';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Label}from'@/components/ui/label';
import{Select,SelectContent,SelectItem,SelectTrigger,SelectValue}from'@/components/ui/select';
import{useToast}from'@/hooks/use-toast';

const BRL=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const hoje=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
const normalizar=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
const novoItem=()=>({id:crypto.randomUUID(),servico_id:'',valor:0});
const moeda=v=>BRL.format(Number(v||0));
const numero=v=>{const n=String(v??'').replace(/\D/g,'');return n?Number(n)/100:0};
const entrada=v=>{const n=String(v??'').replace(/\D/g,'');return n?BRL.format(Number(n)/100):''};
const itemStyle="cursor-pointer transition-colors hover:bg-cyan-500/15 hover:text-cyan-400 focus:bg-cyan-500/20 focus:text-cyan-400 data-[highlighted]:bg-cyan-500/20 data-[highlighted]:text-cyan-400";

export default function NovoLancamentoAgrupado({open,onClose,onSaved}){
 const{user,isAdmin,activeOrganization,organizationLoading}=useAuth();
 const orgId=activeOrganization?.id;
 const{toast}=useToast();
 const{servicos,clientes,tiposFolha}=useServiceCache();
 const{stockData}=useEstoqueCalculation();
 const[data,setData]=useState(hoje);
 const[clienteId,setClienteId]=useState('');
 const[itens,setItens]=useState([novoItem()]);
 const[status,setStatus]=useState('DEVENDO');
 const[forma,setForma]=useState('');
 const[folhas,setFolhas]=useState([]);
 const[saving,setSaving]=useState(false);
 const total=useMemo(()=>itens.reduce((s,i)=>s+Number(i.valor||0),0),[itens]);
 const usaFolhas=itens.some(i=>servicos.find(x=>x.id===i.servico_id)?.usa_folha);
 const estoqueAtual=useMemo(()=>Object.fromEntries(Object.entries(stockData||{}).map(([k,v])=>[k,v.estoqueAtual])),[stockData]);
 const update=(id,servicoId)=>setItens(old=>old.map(i=>i.id===id?{...i,servico_id:servicoId,valor:Number(servicos.find(s=>s.id===servicoId)?.valor||0)}:i));
 const updateValor=(id,value)=>setItens(old=>old.map(i=>i.id===id?{...i,valor:numero(value)}:i));
 const add=()=>setItens(old=>[...old,novoItem()]);
 const remove=id=>setItens(old=>old.length>1?old.filter(i=>i.id!==id):old);
 const fechar=()=>{
  if(saving)return;
  setData(hoje());setClienteId('');setItens([novoItem()]);setStatus('DEVENDO');setForma('');setFolhas([]);
  onClose?.();
 };
 const salvar=async()=>{
  if(saving)return;
  if(!user?.id||!orgId||organizationLoading){toast({title:'Organização indisponível',variant:'destructive'});return}
  if(!data||!clienteId||!itens.length||itens.some(i=>!i.servico_id||Number(i.valor)<=0)){toast({title:'Preencha os serviços e seus valores.',variant:'destructive'});return}
  if(total<=0){toast({title:'Valor inválido',description:'Informe valores maiores que zero.',variant:'destructive'});return}
  if(status==='PAGO'&&!forma){toast({title:'Informe a forma de pagamento.',variant:'destructive'});return}
  if(usaFolhas&&(!folhas.length||folhas.some(f=>!f.tipo_folha||Number(f.quantidade)<=0))){toast({title:'Confira as folhas utilizadas.',variant:'destructive'});return}
  setSaving(true);
  try{
   const tiposRes=await getAccessibleDataQuery(user.id,isAdmin,'lm_tipos_folha','tipo_folha,preco,is_special,insumo_id',orgId);
   if(tiposRes.error)throw tiposRes.error;
   const tipos=new Map((tiposRes.data||[]).map(t=>[normalizar(t.tipo_folha),t]));
   const folhasProntas=usaFolhas?await Promise.all(folhas.map(async f=>{
    if(f.e_rascunho||!f.tipo_folha||Number(f.quantidade)<=0)return f;
    const custo=await resolverCustoUnitarioMaterial({supabase,userId:user.id,organizationId:orgId,tipoFolha:f.tipo_folha,dataReferencia:data,tipoCadastro:tipos.get(normalizar(f.tipo_folha))});
    if(!custo?.ok)return{...f,custo_automatico:false,custo_pendente:true,custo_origem:'pendente',custo_estimado:false};
    return{...f,custo_automatico:true,custo_pendente:false,custo_unitario:custo.unitario,custo_total:Math.round(Number(f.quantidade)*Number(custo.unitario)*100)/100,custo_origem:custo.origem,custo_estimado:!!custo.estimado,custo_data_compra:custo.dataCompra||null};
   })):null;
   const itensProntos=itens.map((item,index)=>({servico_id:item.servico_id,valor:Number(item.valor),folhas_gastas:index===0?folhasProntas:null}));
   const{data:novoId,error}=await supabase.rpc('lm_criar_lancamento_servicos',{p_data:data,p_organizacao_id:orgId,p_cliente_id:clienteId,p_itens:itensProntos,p_valor_recebido:status==='PAGO'?total:0,p_forma_pagamento:status==='PAGO'?forma:null});
   if(error)throw error;
   if(!novoId)throw new Error('O lançamento não retornou identificador.');
   toast({title:'Lançamento registrado',description:`${itens.length} serviço(s) • ${moeda(total)}`});
   fechar();await onSaved?.(novoId);
  }catch(e){console.error('[Lançamento agrupado]',e);toast({title:'Erro ao salvar',description:e.message||'Não foi possível registrar.',variant:'destructive'})}
  finally{setSaving(false)}
 };
 return <ModalLancamentoPadrao open={open} onClose={fechar} title="Novo Serviço" description="Registre um ou mais serviços." icon={Receipt} theme="cyan" footer={<><Button type="button" variant="outline" onClick={fechar} disabled={saving}>Cancelar</Button><Button type="button" onClick={salvar} disabled={saving||organizationLoading||!orgId} className="text-white" style={{background:'hsl(190 90% 50%)'}}>{saving?<><Loader2 className="mr-2 h-4 w-4 animate-spin"/>Salvando...</>:'Salvar'}</Button></>}>
  <div className="max-h-[calc(100vh-300px)] space-y-5 overflow-y-auto overflow-x-hidden pr-1">
   <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
    <div className="space-y-2"><Label>Data *</Label><Input type="date" value={data} onChange={e=>setData(e.target.value)} disabled={saving} className="h-11 rounded-xl bg-input"/></div>
    <div className="space-y-2"><Label>Valor total</Label><Input value={moeda(total)} readOnly disabled className="h-11 rounded-xl bg-muted font-semibold tabular-nums"/></div>
   </div>
   <div className="space-y-3">
    <Label>Serviço *</Label>
    {itens.map((item,index)=><div key={item.id} className="space-y-2">
     <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1"><Select value={item.servico_id} onValueChange={v=>update(item.id,v)} disabled={saving}><SelectTrigger className="h-11 rounded-xl bg-input"><SelectValue placeholder="Selecione o serviço"/></SelectTrigger><SelectContent>{servicos.map(s=><SelectItem key={s.id} value={s.id} className={itemStyle}>{s.servico}</SelectItem>)}</SelectContent></Select></div>
      {itens.length>1&&<Button type="button" variant="ghost" size="icon" onClick={()=>remove(item.id)} disabled={saving}><Trash2 className="h-4 w-4 text-red-500"/></Button>}
     </div>
     {item.servico_id&&<div className="space-y-2"><Label>Valor do serviço *</Label><Input inputMode="numeric" value={entrada(Math.round(Number(item.valor||0)*100))} onChange={e=>updateValor(item.id,e.target.value)} disabled={saving} placeholder="R$ 0,00" className="h-11 rounded-xl bg-input tabular-nums"/></div>}
    </div>)}
    <Button type="button" size="sm" variant="outline" onClick={add} disabled={saving}><Plus className="mr-1 h-4 w-4"/>Adicionar Serviço</Button>
   </div>
   <div className="space-y-2"><Label>Cliente *</Label><Select value={clienteId} onValueChange={setClienteId} disabled={saving}><SelectTrigger className="h-11 rounded-xl bg-input"><SelectValue placeholder="Selecione o cliente"/></SelectTrigger><SelectContent>{clientes.map(c=><SelectItem key={c.id} value={c.id} className={itemStyle}>{c.nome}</SelectItem>)}</SelectContent></Select></div>
   <div className="space-y-2"><Label>Status *</Label><Select value={status} onValueChange={v=>{setStatus(v);if(v==='DEVENDO')setForma('')}} disabled={saving}><SelectTrigger className="h-11 rounded-xl bg-input"><SelectValue placeholder="Selecione o status"/></SelectTrigger><SelectContent><SelectItem value="DEVENDO" className={itemStyle}>Devendo</SelectItem><SelectItem value="PAGO" className={itemStyle}>Pago</SelectItem></SelectContent></Select></div>
   {status==='PAGO'&&<div className="space-y-2"><Label>Forma de pagamento *</Label><Select value={forma} onValueChange={setForma} disabled={saving}><SelectTrigger className="h-11 rounded-xl bg-input"><SelectValue placeholder="Selecione a forma de pagamento"/></SelectTrigger><SelectContent>{['Dinheiro','PIX','Cartão de Crédito','Cartão de Débito'].map(v=><SelectItem key={v} value={v} className={itemStyle}>{v}</SelectItem>)}</SelectContent></Select></div>}
   {usaFolhas&&<div className="space-y-2 border-t border-border pt-4"><Label>Folhas usadas</Label><FolhasTable folhas={folhas} setFolhas={setFolhas} tiposFolha={tiposFolha} estoqueAtual={estoqueAtual} disabled={saving}/></div>}
  </div>
 </ModalLancamentoPadrao>;
}
