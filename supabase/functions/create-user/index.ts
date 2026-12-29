import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from './cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const response = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  let supabaseAdmin;
  let createdUserId: string | null = null;

  try {
    supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return response({ error: 'Não autenticado.' }, 401);

    const { data: { user: admin }, error: authError } =
      await supabaseAdmin.auth.getUser(token);

    if (authError || !admin) return response({ error: 'Sessão inválida.' }, 401);

    const { email, password, nome, organization_id } = await req.json();

    if (!email?.trim() || !password || password.length < 6 || !nome?.trim() || !organization_id) {
      return response({ error: 'Dados obrigatórios inválidos.' }, 400);
    }

    const { data: membership } = await supabaseAdmin
      .from('organizacao_usuarios')
      .select('id')
      .eq('user_id', admin.id)
      .eq('organizacao_id', organization_id)
      .eq('status', 'ativo')
      .in('papel', ['proprietario', 'admin'])
      .maybeSingle();

    if (!membership) {
      return response({ error: 'Você não administra esta organização.' }, 403);
    }

    const { data: organization } = await supabaseAdmin
      .from('organizacoes')
      .select('id')
      .eq('id', organization_id)
      .eq('status', 'ativa')
      .maybeSingle();

    if (!organization) return response({ error: 'Organização inativa ou inexistente.' }, 404);

    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: email.trim().toLowerCase(),
      password,
      email_confirm: true
    });

    if (error) throw error;

    createdUserId = data.user.id;

    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .update({ nome: nome.trim() })
      .eq('id', createdUserId);

    if (profileError) throw profileError;

    const { error: membershipError } = await supabaseAdmin
      .from('organizacao_usuarios')
      .insert({
        user_id: createdUserId,
        organizacao_id: organization_id,
        papel: 'usuario',
        status: 'ativo'
      });

    if (membershipError) throw membershipError;

    return response({ success: true, user: data.user });
  } catch (error) {
    if (createdUserId && supabaseAdmin) {
      await supabaseAdmin.auth.admin.deleteUser(createdUserId);
    }

    return response({
      error: error instanceof Error ? error.message : 'Erro ao criar usuário.'
    }, 400);
  }
});

