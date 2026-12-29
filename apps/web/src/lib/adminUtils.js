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

  if (!data?.user?.id) {
    throw new Error('Usuário criado sem identificação.');
  }

  return {
    success: true,
    user: data.user
  };
};

export const updateUserModules = async (
  userId,
  email,
  password,
  modules,
  sharingPreferences = {},
  nome
) => {
  const profileUpdate = {
    allowed_modules: modules,
    data_sharing_preferences: sharingPreferences
  };

  if (typeof nome === 'string') {
    profileUpdate.nome = nome.trim();
  }

  const { error } = await supabase
    .from('profiles')
    .update(profileUpdate)
    .eq('id', userId);

  if (error) throw error;

  return { success: true };
};

export const deleteUser = async (userId, force = false) => {
  const {
    data: { session }
  } = await supabase.auth.getSession();

  const supabaseUrl = supabase.supabaseUrl;
  const supabaseKey = supabase.supabaseKey;

  if (!supabaseUrl) {
    throw new Error('Supabase URL não encontrada.');
  }

  if (!session?.access_token) {
    throw new Error('Sessão não encontrada.');
  }

  const response = await fetch(
    `${supabaseUrl}/functions/v1/delete-user-by-id`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
        apikey: supabaseKey
      },
      body: JSON.stringify({ userId, force })
    }
  );

  const body = await response.json().catch(() => ({}));

  if (response.status === 409) {
    return {
      success: false,
      status: 409,
      tables: body.tables || []
    };
  }

  if (!response.ok) {
    throw new Error(body.error || 'Falha ao excluir usuário.');
  }

  return { success: true };
};

export const getAllUsers = async () => {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, nome, email, is_admin, allowed_modules')
    .order('nome', { ascending: true });

  if (error) throw error;

  return {
    success: true,
    users: data || []
  };
};
