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
import{Card,CardContent}from'@/components/ui/card';
import{Select,SelectContent,SelectItem,SelectTrigger,SelectValue}from'@/components/ui/select';
import{Alert,AlertDescription}from'@/components/ui/alert';
import{useToast}from'@/hooks/use-toast';

const BRL=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const money=v=>{const d=String(v??'').replace(/\D/g,'');return d?Number(d)/100:0};
const moneyText=v=>v?BRL.format(money(v)):'';
const normalizar=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
const hoje=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
const novoItem=()=>({id:crypto.randomUUID(),servico_id:'',valor:''});

export default function NovoLancamentoAgrupado({open,onClose,onSaved}){
 const{user,isAdmin,activeOrganization,organizationLoading}=useAuth();
 const orgId=activeOrganization?.id;
 const{toast}=useToast();
 const{servicos,clientes,tiposFolha}=useServiceCache();
 const{stockData}=useEstoqueCalculation();
 const[data,setData]=useState(hoje);
 const[clienteId,setClienteId]=useState('');
 const[itens,setItens]=useState([novoItem()]);
 const[folhas,setFolhas]=useState([]);
 const[recebido,setRecebido]=useState('');
 const[forma,setForma]=useState('');
 const[saving,setSaving]=useState(false);
 const total=useMemo(()=>itens.reduce((s,i)=>s+money(i.valor),0),[itens]);
 const valorRecebido=money(recebido),saldo=Math.max(0,total-valorRecebido);
 const usaFolhas=itens.some(i=>servicos.find(s=>s.id===i.servico_id)?.usa_folha);
 const estoqueAtual=useMemo(()=>Object.fromEntries(Object.entries(stockData||{}).map(([k,v])=>[k,v.estoqueAtual])),[stockData]);
 const update=(id,field,value)=>setItens(old=>old.map(i=>i.id===id?{...i,[field]:value}:i));
 const add=()=>setItens(old=>[...old,novoItem()]);
 const remove=id=>setItens(old=>old.length>1?old.filter(i=>i.id!==id):old);
 const fechar=()=>{
  if(saving)return;
  setData(hoje());setClienteId('');setItens([novoItem()]);setFolhas([]);setRecebido('');setForma('');
  onClose?.();
 };
 const salvar=async()=>{
  if(saving)return;
  if(organizationLoading||!orgId||!user?.id){toast({title:'Organização indisponível',description:'Aguarde a organização ativa.',variant:'destructive'});return}
  if(!data||!clienteId||!itens.length){toast({title:'Preencha os dados do lançamento.',variant:'destructive'});return}
  if(itens.some(i=>!i.servico_id||money(i.valor)<=0)){toast({title:'Revise os serviços',description:'Selecione cada serviço e informe um valor maior que zero.',variant:'destructive'});return}
  if(valorRecebido>total){toast({title:'Pagamento inválido',description:'O valor recebido não pode ultrapassar o total.',variant:'destructive'});return}
  if(valorRecebido>0&&!forma){toast({title:'Informe a forma de pagamento.',variant:'destructive'});return}
  if(usaFolhas&&(!folhas.length||folhas.some(f=>!f.tipo_folha||Number(f.quantidade)<=0))){toast({title:'Consumo de folhas incompleto',description:'Confira a seção geral de folhas utilizadas.',variant:'destructive'});return}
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
   const itensProntos=itens.map((item,index)=>({servico_id:item.servico_id,valor:money(item.valor),folhas_gastas:index===0?folhasProntas:null}));
   const{data:novoId,error}=await supabase.rpc('lm_criar_lancamento_servicos',{p_data:data,p_organizacao_id:orgId,p_cliente_id:clienteId,p_itens:itensProntos,p_valor_recebido:valorRecebido,p_forma_pagamento:valorRecebido>0?forma:null});
   if(error)throw error;
   if(!novoId)throw new Error('A operação não retornou o identificador do lançamento.');
   toast({title:'Lançamento registrado',description:`${itens.length} serviço(s) incluído(s). Total: ${BRL.format(total)}.`});
   fechar();await onSaved?.(novoId);
  }catch(e){
   console.error('[Lançamento agrupado]',e);
   toast({title:'Não foi possível salvar',description:e.message||'Erro ao registrar o lançamento.',variant:'destructive'});
  }finally{setSaving(false)}
 };
 return <ModalLancamentoPadrao open={open} onClose={fechar} title="Novo Serviço" description="Adicione um ou mais serviços ao mesmo lançamento." icon={Receipt} theme="cyan" footer={<><Button type="button" variant="outline" onClick={fechar} disabled={saving}>Cancelar</Button><Button type="button" onClick={salvar} disabled={saving||organizationLoading||!orgId} className="text-white" style={{background:'hsl(190 90% 50%)'}}>{saving?<><Loader2 className="mr-2 h-4 w-4 animate-spin"/>Salvando...</>:'Salvar lançamento'}</Button></>}>
  <div className="max-h-[calc(100vh-300px)] space-y-5 overflow-y-auto overflow-x-hidden pr-1">
   <div className="grid gap-4 sm:grid-cols-2">
    <div className="space-y-2"><Label>Data *</Label><Input type="date" value={data} onChange={e=>setData(e.target.value)} disabled={saving} className="h-11 rounded-xl bg-input"/></div>
    <div className="space-y-2"><Label>Cliente *</Label><Select value={clienteId} onValueChange={setClienteId} disabled={saving}><SelectTrigger className="h-11 rounded-xl bg-input"><SelectValue placeholder="Selecione o cliente"/></SelectTrigger><SelectContent>{clientes.map(c=><SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent></Select></div>
   </div>
   <div className="space-y-3">
    <div className="flex items-center justify-between gap-2"><div><Label className="text-base">Serviços *</Label><p className="text-xs text-muted-foreground">Informe o tipo e o valor de cada serviço.</p></div><Button type="button" size="sm" variant="outline" onClick={add} disabled={saving}><Plus className="mr-1 h-4 w-4"/>Adicionar Serviço</Button></div>
    {itens.map((item,index)=><Card key={item.id} className="border-border"><CardContent className="grid gap-3 p-3 sm:grid-cols-[1fr_180px_36px] sm:items-end">
     <div className="space-y-2"><Label>Serviço {index+1} *</Label><Select value={item.servico_id} onValueChange={v=>update(item.id,'servico_id',v)} disabled={saving}><SelectTrigger className="h-11 rounded-xl bg-input"><SelectValue placeholder="Selecione o serviço"/></SelectTrigger><SelectContent>{servicos.map(s=><SelectItem key={s.id} value={s.id}>{s.servico}{s.usa_folha?' 📄':''}</SelectItem>)}</SelectContent></Select></div>
     <div className="space-y-2"><Label>Valor (R$) *</Label><Input inputMode="numeric" value={item.valor} placeholder="R$ 0,00" onChange={e=>update(item.id,'valor',moneyText(e.target.value))} disabled={saving} className="h-11 rounded-xl bg-input"/></div>
     <Button type="button" size="icon" variant="ghost" onClick={()=>remove(item.id)} disabled={saving||itens.length===1} title="Remover serviço"><Trash2 className="h-4 w-4 text-red-500"/></Button>
    </CardContent></Card>)}
   </div>
   {usaFolhas&&<div className="space-y-2 border-t border-border pt-4"><Label className="text-base">Folhas utilizadas</Label><p className="text-xs text-muted-foreground">Seleção geral do lançamento. O consumo será registrado uma única vez.</p><FolhasTable folhas={folhas} setFolhas={setFolhas} tiposFolha={tiposFolha} estoqueAtual={estoqueAtual} disabled={saving}/></div>}
   <Card className="border-cyan-500/30"><CardContent className="space-y-3 p-4">
    <div className="flex justify-between text-lg font-bold"><span>Total dos serviços</span><span>{BRL.format(total)}</span></div>
    <div className="grid gap-3 sm:grid-cols-2">
     <div className="space-y-2"><Label>Valor recebido agora</Label><Input inputMode="numeric" value={recebido} placeholder="R$ 0,00" onChange={e=>setRecebido(moneyText(e.target.value))} disabled={saving}/></div>
     <div className="space-y-2"><Label>Forma de pagamento</Label><Select value={forma} onValueChange={setForma} disabled={saving||valorRecebido<=0}><SelectTrigger><SelectValue placeholder="Selecione"/></SelectTrigger><SelectContent>{['Dinheiro','PIX','Cartão de Crédito','Cartão de Débito'].map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select></div>
    </div>
    <div className="flex justify-between border-t pt-3"><span className="text-muted-foreground">Saldo pendente</span><strong>{BRL.format(saldo)}</strong></div>
    <Alert><AlertDescription>{valorRecebido===0?'O lançamento ficará DEVENDO.':saldo===0?'O lançamento será registrado como PAGO.':'O lançamento ficará PARCIAL.'}</AlertDescription></Alert>
   </CardContent></Card>
  </div>
 </ModalLancamentoPadrao>;
}
