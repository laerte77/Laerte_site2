import { supabase } from '@/lib/customSupabaseClient';

/**
 * Verifica se a organização está ativa.
 * Valores desconhecidos são bloqueados por segurança.
 */
const isOrganizationActive = (status) => {
  const normalized = String(status || '').trim().toLowerCase();

  return ['ativo', 'ativa', 'active'].includes(normalized);
};

/**
 * Busca as organizações vinculadas ao usuário autenticado.
 */
export const fetchUserOrganizations = async (userId) => {
  if (!userId) {
    throw new Error('Usuário não identificado.');
  }

  const { data: memberships, error: membershipError } = await supabase
    .from('organizacao_usuarios')
    .select('id, organizacao_id, user_id, papel, status')
    .eq('user_id', userId)
    .eq('status', 'ativo');

  if (membershipError) throw membershipError;

  if (!memberships?.length) return [];

  const organizationIds = [
    ...new Set(memberships.map(item => item.organizacao_id))
  ];

  const { data: organizations, error: organizationError } = await supabase
    .from('organizacoes')
    .select('id, nome, slug, status')
    .in('id', organizationIds);

  if (organizationError) throw organizationError;

  return memberships
    .map(membership => {
      const organization = organizations?.find(
        item => item.id === membership.organizacao_id
      );

      if (!organization || !isOrganizationActive(organization.status)) {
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
 * Carrega módulos habilitados e permissões individuais
 * da organização selecionada.
 */
export const fetchOrganizationAuthorizations = async (
  userId,
  organizationId
) => {
  if (!userId || !organizationId) {
    throw new Error('Usuário ou organização não identificados.');
  }

  // Confirma novamente o vínculo ativo.
  const { data: membership, error: membershipError } = await supabase
    .from('organizacao_usuarios')
    .select('id, papel, status')
    .eq('user_id', userId)
    .eq('organizacao_id', organizationId)
    .eq('status', 'ativo')
    .maybeSingle();

  if (membershipError) throw membershipError;

  if (!membership) {
    throw new Error('Você não possui vínculo ativo com esta organização.');
  }

  // Confirma a situação da organização.
  const { data: organization, error: organizationError } = await supabase
    .from('organizacoes')
    .select('id, nome, slug, status')
    .eq('id', organizationId)
    .maybeSingle();

  if (organizationError) throw organizationError;

  if (!organization || !isOrganizationActive(organization.status)) {
    throw new Error('Esta organização não está ativa.');
  }

  // Busca os módulos habilitados para a organização.
  const { data: modules, error: modulesError } = await supabase
    .from('organizacao_modulos')
    .select('id, modulo_key, ativo')
    .eq('organizacao_id', organizationId)
    .eq('ativo', true);

  if (modulesError) throw modulesError;

  // Busca as permissões individuais do usuário.
  const { data: permissions, error: permissionsError } = await supabase
    .from('organizacao_permissoes')
    .select(
      'id, modulo_key, menu_key, pode_visualizar, pode_criar, pode_editar, pode_excluir'
    )
    .eq('organizacao_id', organizationId)
    .eq('user_id', userId);

  if (permissionsError) throw permissionsError;

  return {
    organization,
    membership,
    modules: modules || [],
    permissions: permissions || []
  };
};
