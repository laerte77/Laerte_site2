import { parse, setDate, addMonths, getDaysInMonth } from 'date-fns';

// Retorna a competência { mes, ano } (mês 0-indexado) da fatura
// à qual pertence uma parcela, com base no dia de fechamento do cartão.
//
// A fatura do mês M cobre o período
// [fechamento(M-1), fechamento(M) - 1].
//
// Uma compra/parcela em D pertence à fatura seguinte quando
// D >= fechamento do próprio mês.
//
// Exemplo:
// Fechamento dia 15:
// Compra em 14/01 -> fatura de janeiro.
// Compra em 15/01 -> fatura de fevereiro.
//
// O fechamento é ajustado ao último dia real do mês,
// respeitando cartões com fechamento 29, 30 ou 31.

export const competenciaFatura = (dataStr, diaFechamento) => {
  if (!dataStr) return null;

  let d;

  try {
    d = parse(dataStr, 'yyyy-MM-dd', new Date());
  } catch {
    return null;
  }

  if (Number.isNaN(d.getTime())) return null;

  const diaConfigurado = Math.max(
    parseInt(diaFechamento, 10) || 1,
    1
  );

  // Ajusta o fechamento ao último dia real do mês.
  const dia = Math.min(
    diaConfigurado,
    getDaysInMonth(d)
  );

  const fechamentoMes = setDate(d, dia);

  if (d >= fechamentoMes) {
    const proximo = addMonths(d, 1);

    return {
      mes: proximo.getMonth(),
      ano: proximo.getFullYear()
    };
  }

  return {
    mes: d.getMonth(),
    ano: d.getFullYear()
  };
};

// Verifica se uma parcela pertence à competência informada.
export const pertenceCompetencia = (
  dataStr,
  diaFechamento,
  mes,
  ano
) => {
  const comp = competenciaFatura(dataStr, diaFechamento);

  return !!comp &&
    comp.mes === mes &&
    comp.ano === ano;
};
