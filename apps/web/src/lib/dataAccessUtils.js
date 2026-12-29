import { supabase } from './customSupabaseClient';

const detectModule = (tableName) => {
  if (!tableName) return null;

  if (tableName.includes('barbearia')) return 'barbearia';

  if (
    tableName.startsWith('lm_') ||
    tableName.includes('impressoes')
  ) {
    return 'lm-impressoes';
  }

  if (
    tableName.includes('igreja') ||
    tableName.includes('cargos') ||
    tableName.includes('tipos_entrada') ||
    tableName.includes('dizimistas') ||
    tableName.includes('classes') ||
    tableName.includes('conjuntos') ||
    tableName.includes('funcoes')
  ) {
    return 'igreja';
  }

  if (tableName.startsWith('ent_')) return 'entretenimento';

  if (
    tableName.includes('pessoal') ||
    tableName === 'metas' ||
    tableName === 'aportes' ||
    tableName === 'rendimentos' ||
    tableName === 'leituras' ||
    tableName === 'livros' ||
    tableName === 'receitas' ||
    tableName === 'despesas' ||
    tableName === 'tipos_despesa' ||
    tableName === 'tipos_receita' ||
    tableName === 'despesas_previstas'
  ) {
    return 'pessoal';
  }

  return null;
};

/**
 * Consulta dados respeitando a organização ativa.
 *
 * organizationId é opcional para manter compatibilidade
 * com os componentes antigos que ainda não foram migrados.
 *
 * Quando informado, o filtro organizacional é aplicado
 * inclusive para administradores globais.
 */
export const getAccessibleDataQuery = (
  userId,
  isAdmin,
  tableName,
  selectQuery = '*',
  organizationId = null
) => {
  if (!tableName) {
    console.error('[DataAccessUtils] Table name is missing.');

    throw new Error(
      'O nome da tabela é obrigatório para realizar a consulta.'
    );
  }

  let query = supabase
    .from(tableName)
    .select(selectQuery);

  // O isolamento organizacional tem prioridade sobre
  // o compartilhamento e sobre a administração global.
  if (organizationId) {
    query = query.eq('organizacao_id', organizationId);
  }

  // Administradores globais não recebem filtro por user_id,
  // mas continuam respeitando organizationId quando informado.
  if (!isAdmin) {
    if (!userId) {
      console.warn(
        `[DataAccessUtils] User ID is null for non-admin request on table ${tableName}.`
      );

      query = query.eq(
        'user_id',
        '00000000-0000-0000-0000-000000000000'
      );

      return query;
    }

    let sharingPrefs = {};

    try {
      sharingPrefs = JSON.parse(
        localStorage.getItem('data_sharing_preferences') || '{}'
      );
    } catch (error) {
      console.error(
        '[DataAccessUtils] Error parsing sharing preferences:',
        error
      );
    }

    const moduleName = detectModule(tableName);

    let isShared = true;

    if (moduleName === 'igreja') {
      isShared =
        sharingPrefs['igreja'] !== false &&
        sharingPrefs['igreja_realtime'] !== false;
    } else {
      isShared = moduleName
        ? sharingPrefs[moduleName] !== false
        : true;
    }

    if (!isShared) {
      query = query.eq('user_id', userId);
    }
  }

  return query;
};

/**
 * Verificação de acesso legado por usuário.
 *
 * Não substitui a validação organizacional.
 */
export const canAccessData = (
  userId,
  isAdmin,
  targetUserId
) => {
  if (isAdmin) return true;

  if (!userId || !targetUserId) return false;

  return userId === targetUserId;
};
