import { supabase } from '@/lib/customSupabaseClient';

export const createUserWithModules = async (
  email,
  password,
  modules,
  sharingPreferences = {},
  nome = ''
) => {
  try {
    const { data: authData, error: authError } = await supabase.functions.invoke('create-user', {
      body: { email, password, allowed_modules: modules }
    });

    if (authError) throw authError;
    if (authData?.error) throw new Error(authData.error);

    const { data: usersData, error: usersError } = await supabase.functions.invoke('list-users');
    if (usersError) throw usersError;

    const newUser = usersData?.users?.find(u => u.email === email);
    if (!newUser) throw new Error('Usuário criado, mas não foi possível localizá-lo para vínculo.');

    const { error: dbError } = await supabase
      .from('usuarios_sistema')
      .insert([{
        id: newUser.id,
        email,
        modulos_acesso: modules,
        data_sharing_preferences: sharingPreferences
      }]);

    if (dbError) throw dbError;

    const { error: profileError } = await supabase
      .from('profiles')
      .update({
        nome: nome.trim(),
        allowed_modules: modules,
        data_sharing_preferences: sharingPreferences
      })
      .eq('id', newUser.id);

    if (profileError) throw profileError;

    return { success: true, user: newUser };
  } catch (error) {
    console.error('Error in createUserWithModules:', error);
    throw error;
  }
};

export const updateUserModules = async (
  userId,
  email,
  password,
  modules,
  sharingPreferences = {},
  nome
) => {
  try {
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

    if (typeof nome === 'string') {
      profileUpdate.nome = nome.trim();
    }

    const { error: profileError } = await supabase
      .from('profiles')
      .update(profileUpdate)
      .eq('id', userId);

    if (profileError) throw profileError;

    return { success: true };
  } catch (error) {
    console.error('Error in updateUserModules:', error);
    throw error;
  }
};

export const deleteUser = async (userId, force = false) => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const supabaseUrl = supabase.supabaseUrl;
    const supabaseKey = supabase.supabaseKey;

    if (!supabaseUrl) {
      throw new Error('Supabase URL is missing');
    }

    const res = await fetch(`${supabaseUrl}/functions/v1/delete-user-by-id`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${session?.access_token}`,
        'Content-Type': 'application/json',
        'apikey': supabaseKey
      },
      body: JSON.stringify({ userId, force })
    });

    if (res.status === 409) {
      const body = await res.json();
      return { success: false, status: 409, tables: body.tables };
    }

    if (!res.ok) {
      const body = await res.json().catch(() => ({
        error: 'Erro desconhecido ao deletar.'
      }));
      throw new Error(body.error || 'Falha na comunicação com o servidor ao deletar usuário.');
    }

    return { success: true };
  } catch (error) {
    console.error('Error in deleteUser:', error);
    throw error;
  }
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

    const users = (data || []).map(user => ({
      ...user,
      nome: profilesById[user.id]?.nome || ''
    }));

    return { success: true, users };
  } catch (error) {
    console.error('Error in getAllUsers:', error);

    const { data: edgeData } = await supabase.functions.invoke('list-users');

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
