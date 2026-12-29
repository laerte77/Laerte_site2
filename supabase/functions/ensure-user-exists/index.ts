import { corsHeaders } from './cors.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

Deno.serve(async req => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const response = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json'
      }
    });

  try {
    const authorization = req.headers.get('Authorization');

    if (!authorization) {
      return response({ error: 'Não autenticado.' }, 401);
    }

    const token = authorization.replace(/^Bearer\s+/i, '');

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const {
      data: { user: authUser },
      error: authError
    } = await supabaseAdmin.auth.getUser(token);

    if (authError || !authUser) {
      return response({ error: 'Sessão inválida.' }, 401);
    }

    const body = await req.json().catch(() => ({}));

    if (body.userId !== authUser.id) {
      return response({ error: 'Identificação de usuário inválida.' }, 403);
    }

    const email = authUser.email?.trim().toLowerCase();

    if (!email) {
      return response({ error: 'Usuário sem e-mail cadastrado.' }, 400);
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .upsert(
        {
          id: authUser.id,
          email
        },
        { onConflict: 'id', ignoreDuplicates: true }
      )
      .select()
      .maybeSingle();

    if (profileError) throw profileError;

    let currentProfile = profile;

    if (!currentProfile) {
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .single();

      if (error) throw error;
      currentProfile = data;
    }

    const { data: memberships, error: membershipError } = await supabaseAdmin
      .from('organizacao_usuarios')
      .select('id, organizacao_id, papel, status')
      .eq('user_id', authUser.id)
      .eq('status', 'ativo');

    if (membershipError) throw membershipError;

    return response({
      data: currentProfile,
      organizations: memberships || []
    });
  } catch (error) {
    console.error('ensure-user-exists error:', error);

    return response({
      error: error instanceof Error
        ? error.message
        : 'Erro ao verificar usuário.'
    }, 400);
  }
});
