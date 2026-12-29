import { supabase } from '@/lib/customSupabaseClient';

export const createUserWithModules = async (
  email,
  password,
  organizationId,
  nome,
  sharingPreferences = {}
) => {
  const normalizedEmail = email.trim().toLowerCase();

  const { data, error } = await supabase.functions.invoke('create-user', {
    body: {
      email: normalizedEmail,
      password,
      nome: nome.trim(),
      organization_id: organizationId
    }
  });

  if (error) throw error;
  if (data?.error) throw new Error(data.error);

  const userId = data?.user?.id;
  if (!userId) throw new Error('Usuário criado sem identificação.');

  const { error: systemError } = await supabase
    .from('usuarios_sistema')
    .insert({
      id: userId,
      email: normalizedEmail,
      modulos_acesso: [],
      data_sharing_preferences: sharingPreferences
    });

  if (systemError) throw systemError;

  return { success: true, user: data.user };
};

export const updateUserModules = async (
  userId,
  email,
  password,
  modules,
  sharingPreferences = {},
  nome
) => {
  const { error: dbError } = await supabase
    .from('usuarios_sistema')
    .update({
      modulos_acesso: modules,
      data_sharing_preferences: sharingPreferences,
      atualizado_em: new Date().toISOString()
    })
    .eq('id', userId);

  if (dbError) throw dbError;

  const profileUpdate = {
    allowed_modules: modules,
    data_sharing_preferences: sharingPreferences
  };

  if (typeof nome === 'string') profileUpdate.nome = nome.trim();

  const { error: profileError } = await supabase
    .from('profiles')
    .update(profileUpdate)
    .eq('id', userId);

  if (profileError) throw profileError;

  return { success: true };
};

export const deleteUser = async (userId, force = false) => {
  const { data: { session } } = await supabase.auth.getSession();
  const supabaseUrl = supabase.supabaseUrl;
  const supabaseKey = supabase.supabaseKey;

  if (!supabaseUrl) throw new Error('Supabase URL não encontrada.');

  const response = await fetch(
    `${supabaseUrl}/functions/v1/delete-user-by-id`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        'Content-Type': 'application/json',
        apikey: supabaseKey
      },
      body: JSON.stringify({ userId, force })
    }
  );

  if (response.status === 409) {
    const body = await response.json();
    return { success: false, status: 409, tables: body.tables };
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || 'Falha ao excluir usuário.');
  }

  return { success: true };
};

export const getAllUsers = async () => {
  try {
    const { data, error } = await supabase
      .from('usuarios_sistema')
      .select('*')
      .order('criado_em', { ascending: false });

    if (error) throw error;

    const userIds = (data || []).map(user => user.id);
    let profilesById = {};

    if (userIds.length) {
      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('id, nome')
        .in('id', userIds);

      if (profilesError) throw profilesError;

      profilesById = Object.fromEntries(
        (profiles || []).map(profile => [profile.id, profile])
      );
    }

    return {
      success: true,
      users: (data || []).map(user => ({
        ...user,
        nome: profilesById[user.id]?.nome || ''
      }))
    };
  } catch (error) {
    console.error('Erro ao buscar usuários:', error);

    const { data: edgeData, error: edgeError } =
      await supabase.functions.invoke('list-users');

    if (edgeError) throw error;

    if (edgeData?.users) {
      return {
        success: true,
        users: edgeData.users.map(user => ({
          id: user.id,
          email: user.email,
          nome: '',
          modulos_acesso: [],
          data_sharing_preferences: {}
        }))
      };
    }

    throw error;
  }
};
