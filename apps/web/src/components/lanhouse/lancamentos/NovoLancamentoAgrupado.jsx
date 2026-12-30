
import React,{useMemo,useState}from'react';
import{Plus,Trash2,Loader2,Receipt}from'lucide-react';
import{supabase}from'@/lib/customSupabaseClient';
import{useAuth}from'@/contexts/SupabaseAuthContext';
import{useServiceCache}from'@/hooks/useServiceCache';
import{useEstoqueCalculation}from'@/hooks/useEstoqueCalculation';
import{getAccessibleDataQuery}from'@/lib/dataAccessUtils';
import{resolverCustoUnitarioMaterial}from'@/lib/lmCustosMateriais';
import FolhasTable from'@/components/lanhouse/FolhasTable';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Label}from'@/components/ui/label';
import{Card,CardContent}from'@/components/ui/card';
import{Select,SelectContent,SelectItem,SelectTrigger,SelectValue}from'@/components/ui/select';
import{Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter}from'@/components/ui/dialog';
import{Alert,AlertDescription}from'@/components/ui/alert';
import{useToast}from'@/hooks/use-toast';

const BRL=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const money=v=>{const d=String(v??'').replace(/\D/g,'');return d?Number(d)/100:0};
const moneyText=v=>v?BRL.format(money(v)): '';
const normalizar=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();

const novoItem=()=>({id:crypto.randomUUID(),servico_id:'',valor:'',folhas_gastas:[]});

export default function NovoLancamentoAgrupado({open,onClose,onSaved}){
 const{user,isAdmin,activeOrganization,organizationLoading}=useAuth();
 const orgId=activeOrganization?.id;
 const{toast}=useToast();
 const{servicos,clientes,tiposFolha}=useServiceCache();
 const{stockData}=useEstoqueCalculation();
 const[data,setData]=useState(()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'}));
 const[clienteId,setClienteId]=useState('');
 const[itens,setItens]=useState([novoItem()]);
 const[recebido,setRecebido]=useState('');
 const[forma,setForma]=useState('');
 const[saving,setSaving]=useState(false);

 const total=useMemo(()=>itens.reduce((s,i)=>s+money(i.valor),0),[itens]);
 const valorRecebido=money(recebido);
 const saldo=Math.max(0,total-valorRecebido);
 const estoqueAtual=useMemo(()=>Object.fromEntries(Object.entries(stockData||{}).map(([k,v])=>[k,v.estoqueAtual])),[stockData]);

 const update=(id,field,value)=>setItens(old=>old.map(i=>i.id===id?{...i,[field]:value}:i));
 const add=()=>setItens(old=>[...old,novoItem()]);
 const remove=id=>setItens(old=>old.length>1?old.filter(i=>i.id!==id):old);

 const fechar=()=>{
  if(saving)return;
  setData(new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'}));
  setClienteId('');setItens([novoItem()]);setRecebido('');setForma('');
  onClose?.();
 };

 const salvar=async()=>{
  if(saving)return;
  if(organizationLoading||!orgId||!user?.id){toast({title:'Organização indisponível',description:'Aguarde a organização ativa.',variant:'destructive'});return}
  if(!data||!clienteId||!itens.length){toast({title:'Preencha os dados do lançamento.',variant:'destructive'});return}
  if(itens.some(i=>!i.servico_id||money(i.valor)<=0)){toast({title:'Revise os serviços',description:'Selecione cada serviço e informe um valor maior que zero.',variant:'destructive'});return}
  if(total<=0||valorRecebido>total){toast({title:'Pagamento inválido',description:'O valor recebido não pode ultrapassar o total.',variant:'destructive'});return}
  if(valorRecebido>0&&!forma){toast({title:'Informe a forma de pagamento.',variant:'destructive'});return}

  for(const item of itens){
   const servico=servicos.find(s=>s.id===item.servico_id);
   if(servico?.usa_folha){
    if(!item.folhas_gastas.length||item.folhas_gastas.some(f=>!f.tipo_folha||Number(f.quantidade)<=0)){
     toast({title:'Consumo de folhas incompleto',description:`Confira as folhas de ${servico.servico}.`,variant:'destructive'});return;
    }
   }
  }

  setSaving(true);
  try{
   const tiposRes=await getAccessibleDataQuery(user.id,isAdmin,'lm_tipos_folha','tipo_folha,preco,is_special,insumo_id',orgId);
   if(tiposRes.error)throw tiposRes.error;
   const tipos=new Map((tiposRes.data||[]).map(t=>[normalizar(t.tipo_folha),t]));

   const itensProntos=await Promise.all(itens.map(async item=>{
    const servico=servicos.find(s=>s.id===item.servico_id);
    const folhas=servico?.usa_folha?await Promise.all(item.folhas_gastas.map(async f=>{
     if(f.e_rascunho||!f.tipo_folha||Number(f.quantidade)<=0)return f;
     const custo=await resolverCustoUnitarioMaterial({
      supabase,userId:user.id,organizationId:orgId,
      tipoFolha:f.tipo_folha,dataReferencia:data,
      tipoCadastro:tipos.get(normalizar(f.tipo_folha))
     });
     if(!custo?.ok)return{...f,custo_automatico:false,custo_pendente:true,custo_origem:'pendente',custo_estimado:false};
     return{...f,custo_automatico:true,custo_pendente:false,custo_unitario:custo.unitario,custo_total:Math.round(Number(f.quantidade)*Number(custo.unitario)*100)/100,custo_origem:custo.origem,custo_estimado:!!custo.estimado,custo_data_compra:custo.dataCompra||null};
    })):null;
    return{servico_id:item.servico_id,valor:money(item.valor),folhas_gastas:folhas};
   }));

   const{data:novoId,error}=await supabase.rpc('lm_criar_lancamento_servicos',{
    p_data:data,
    p_organizacao_id:orgId,
    p_cliente_id:clienteId,
    p_itens:itensProntos,
    p_valor_recebido:valorRecebido,
    p_forma_pagamento:valorRecebido>0?forma:null
   });
   if(error)throw error;
   if(!novoId)throw new Error('A operação não retornou o identificador do lançamento.');

   toast({title:'Lançamento registrado',description:`${itens.length} serviço(s) incluído(s). Total: ${BRL.format(total)}.`});
   fechar();
   await onSaved?.(novoId);
  }catch(e){
   console.error('[Lançamento agrupado]',e);
   toast({title:'Não foi possível salvar',description:e.message||'Erro ao registrar o lançamento.',variant:'destructive'});
  }finally{setSaving(false)}
 };

 return <Dialog open={open} onOpenChange={v=>!v&&fechar()}>
  <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
   <DialogHeader>
    <DialogTitle className="flex items-center gap-2"><Receipt className="h-5 w-5"/>Novo lançamento de serviços</DialogTitle>
    <DialogDescription>Adicione vários serviços ao mesmo lançamento e informe o valor total de cada serviço.</DialogDescription>
   </DialogHeader>
   <div className="space-y-5">
    <div className="grid gap-4 sm:grid-cols-2">
     <div className="space-y-2"><Label>Data *</Label><Input type="date" value={data} onChange={e=>setData(e.target.value)} disabled={saving}/></div>
     <div className="space-y-2"><Label>Cliente *</Label><Select value={clienteId} onValueChange={setClienteId} disabled={saving}><SelectTrigger><SelectValue placeholder="Selecione o cliente"/></SelectTrigger><SelectContent>{clientes.map(c=><SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent></Select></div>
    </div>
    <div className="flex items-center justify-between gap-2">
     <div><h3 className="font-semibold">Serviços do lançamento</h3><p className="text-xs text-muted-foreground">Cada serviço terá seu próprio valor e consumo de folhas.</p></div>
     <Button type="button" size="sm" variant="outline" onClick={add} disabled={saving}><Plus className="mr-1 h-4 w-4"/>Adicionar</Button>
    </div>
    {itens.map((item,index)=>{
     const servico=servicos.find(s=>s.id===item.servico_id);
     return <Card key={item.id}><CardContent className="space-y-4 p-4">
      <div className="flex items-center justify-between"><span className="font-semibold">Serviço {index+1}</span><Button type="button" size="icon" variant="ghost" onClick={()=>remove(item.id)} disabled={saving||itens.length===1}><Trash2 className="h-4 w-4 text-red-500"/></Button></div>
      <div className="grid gap-3 sm:grid-cols-2">
       <div className="space-y-2"><Label>Tipo do serviço *</Label><Select value={item.servico_id} onValueChange={v=>update(item.id,'servico_id',v)} disabled={saving}><SelectTrigger><SelectValue placeholder="Selecione"/></SelectTrigger><SelectContent>{servicos.map(s=><SelectItem key={s.id} value={s.id}>{s.servico}{s.usa_folha?' 📄':''}</SelectItem>)}</SelectContent></Select></div>
       <div className="space-y-2"><Label>Valor do serviço *</Label><Input inputMode="numeric" value={item.valor} placeholder="R$ 0,00" onChange={e=>update(item.id,'valor',moneyText(e.target.value))} disabled={saving}/></div>
      </div>
      {servico?.usa_folha&&<FolhasTable folhas={item.folhas_gastas} setFolhas={fn=>update(item.id,'folhas_gastas',typeof fn==='function'?fn(item.folhas_gastas):fn)} tiposFolha={tiposFolha} estoqueAtual={estoqueAtual} disabled={saving}/>}
     </CardContent></Card>
    })}
    <Card className="border-cyan-500/30"><CardContent className="space-y-3 p-4">
     <div className="flex justify-between text-lg font-bold"><span>Total do lançamento</span><span>{BRL.format(total)}</span></div>
     <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-2"><Label>Valor recebido agora</Label><Input inputMode="numeric" value={recebido} placeholder="R$ 0,00" onChange={e=>setRecebido(moneyText(e.target.value))} disabled={saving}/></div>
      <div className="space-y-2"><Label>Forma de pagamento</Label><Select value={forma} onValueChange={setForma} disabled={saving||valorRecebido<=0}><SelectTrigger><SelectValue placeholder="Selecione"/></SelectTrigger><SelectContent>{['Dinheiro','PIX','Cartão de Crédito','Cartão de Débito'].map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select></div>
     </div>
     <div className="flex justify-between border-t pt-3"><span className="text-muted-foreground">Saldo pendente</span><strong>{BRL.format(saldo)}</strong></div>
     <Alert><AlertDescription>{valorRecebido===0?'O lançamento ficará DEVENDO.':saldo===0?'O lançamento será registrado como PAGO.':'O lançamento ficará PARCIAL.'}</AlertDescription></Alert>
    </CardContent></Card>
   </div>
   <DialogFooter><Button type="button" variant="outline" onClick={fechar} disabled={saving}>Cancelar</Button><Button type="button" onClick={salvar} disabled={saving||organizationLoading||!orgId}>{saving?<><Loader2 className="mr-2 h-4 w-4 animate-spin"/>Salvando...</>:'Salvar lançamento'}</Button></DialogFooter>
  </DialogContent>
 </Dialog>;
}
