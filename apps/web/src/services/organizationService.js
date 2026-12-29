import { supabase } from '@/lib/customSupabaseClient';

/**
 * Normaliza o status para evitar diferenças de caixa e espaços.
 */
const normalizeStatus = (status) =>
  String(status || '').trim().toLowerCase();

/**
 * Verifica se a organização está ativa.
 * Valores desconhecidos são bloqueados por segurança.
 */
const isOrganizationActive = (status) =>
  ['ativo', 'ativa', 'active'].includes(normalizeStatus(status));

/**
 * Normaliza a chave de um módulo.
 */
const normalizeModuleKey = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replaceAll('_', '-');

/**
 * Busca as organizações vinculadas ao usuário autenticado.
 */
export const fetchUserOrganizations = async (userId) => {
  if (!userId) {
    throw new Error('Usuário não identificado.');
  }

  const {
    data: memberships,
    error: membershipError
  } = await supabase
    .from('organizacao_usuarios')
    .select('id, organizacao_id, user_id, papel, status')
    .eq('user_id', userId)
    .eq('status', 'ativo');

  if (membershipError) {
    throw membershipError;
  }

  if (!memberships?.length) {
    return [];
  }

  // Remove IDs inválidos e duplicados.
  const organizationIds = [
    ...new Set(
      memberships
        .map(item => item.organizacao_id)
        .filter(Boolean)
    )
  ];

  if (!organizationIds.length) {
    return [];
  }

  const {
    data: organizations,
    error: organizationError
  } = await supabase
    .from('organizacoes')
    .select('id, nome, slug, status')
    .in('id', organizationIds);

  if (organizationError) {
    throw organizationError;
  }

  const organizationMap = new Map(
    (organizations || []).map(organization => [
      organization.id,
      organization
    ])
  );

  return memberships
    .map(membership => {
      const organization = organizationMap.get(
        membership.organizacao_id
      );

      if (
        !organization ||
        !isOrganizationActive(organization.status)
      ) {
        return null;
      }

      return {
        ...organization,
        vinculo_id: membership.id,
        user_id: membership.user_id,
        papel: membership.papel,
        vinculo_status: membership.status
      };
    })
    .filter(Boolean);
};

/**
 * Carrega as autorizações da organização selecionada.
 *
 * Confirma:
 * - vínculo ativo do usuário;
 * - organização ativa;
 * - módulos habilitados;
 * - permissões individuais.
 */
export const fetchOrganizationAuthorizations = async (
  userId,
  organizationId
) => {
  if (!userId || !organizationId) {
    throw new Error(
      'Usuário ou organização não identificados.'
    );
  }

  /**
   * 1. Confirma o vínculo ativo.
   */
  const {
    data: membership,
    error: membershipError
  } = await supabase
    .from('organizacao_usuarios')
    .select('id, organizacao_id, user_id, papel, status')
    .eq('user_id', userId)
    .eq('organizacao_id', organizationId)
    .eq('status', 'ativo')
    .maybeSingle();

  if (membershipError) {
    throw membershipError;
  }

  if (!membership) {
    throw new Error(
      'Você não possui vínculo ativo com esta organização.'
    );
  }

  /**
   * 2. Confirma se a organização está ativa.
   */
  const {
    data: organization,
    error: organizationError
  } = await supabase
    .from('organizacoes')
    .select('id, nome, slug, status')
    .eq('id', organizationId)
    .maybeSingle();

  if (organizationError) {
    throw organizationError;
  }

  if (
    !organization ||
    !isOrganizationActive(organization.status)
  ) {
    throw new Error(
      'Esta organização não está ativa.'
    );
  }

  /**
   * 3. Busca módulos e permissões em paralelo.
   */
  const [
    modulesResult,
    permissionsResult
  ] = await Promise.all([
    supabase
      .from('organizacao_modulos')
      .select('id, organizacao_id, modulo_key, ativo')
      .eq('organizacao_id', organizationId)
      .eq('ativo', true),

    supabase
      .from('organizacao_permissoes')
      .select(
        'id, organizacao_id, user_id, modulo_key, menu_key, pode_visualizar, pode_criar, pode_editar, pode_excluir'
      )
      .eq('organizacao_id', organizationId)
      .eq('user_id', userId)
  ]);

  if (modulesResult.error) {
    throw modulesResult.error;
  }

  if (permissionsResult.error) {
    throw permissionsResult.error;
  }

  /**
   * 4. Normaliza e elimina módulos duplicados.
   */
  const modulesMap = new Map();

  (modulesResult.data || []).forEach(item => {
    const key = normalizeModuleKey(item.modulo_key);

    if (!key || item.ativo !== true) {
      return;
    }

    if (!modulesMap.has(key)) {
      modulesMap.set(key, {
        ...item,
        modulo_key: key
      });
    }
  });

  const modules = [...modulesMap.values()];

  /**
   * 5. Retorna os dados autorizados da organização.
   */
  return {
    organization,
    membership,
    modules,
    permissions: permissionsResult.data || []
  };
};

