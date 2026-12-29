import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, UserPlus, RefreshCw, Search, UserMinus, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/customSupabaseClient';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/components/ui/alert-dialog';

const GerenciarUsuarios = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, activeOrganization, organizationLoading } = useAuth();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [removingId, setRemovingId] = useState(null);

  const fetchUsers = useCallback(async () => {
    if (!activeOrganization?.id) {
      setUsers([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const { data: memberships, error } = await supabase
        .from('organizacao_usuarios')
        .select('id, user_id, papel, status')
        .eq('organizacao_id', activeOrganization.id)
        .eq('status', 'ativo');

      if (error) throw error;

      const ids = [...new Set((memberships || []).map(item => item.user_id))];

      if (!ids.length) {
        setUsers([]);
        return;
      }

      const { data: profiles, error: profileError } = await supabase
        .from('profiles')
        .select('id, nome, email')
        .in('id', ids);

      if (profileError) throw profileError;

      const profileMap = Object.fromEntries(
        (profiles || []).map(profile => [profile.id, profile])
      );

      setUsers((memberships || []).map(item => ({
        id: item.user_id,
        vinculo_id: item.id,
        papel: item.papel,
        nome: profileMap[item.user_id]?.nome || '',
        email: profileMap[item.user_id]?.email || ''
      })));
    } catch (error) {
      toast({
        title: 'Erro ao buscar usuários',
        description: error.message,
        variant: 'destructive'
      });
    } finally {
      setLoading(false);
    }
  }, [activeOrganization?.id, toast]);

  useEffect(() => {
    if (!organizationLoading) fetchUsers();
  }, [fetchUsers, organizationLoading]);

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return users;

    return users.filter(item =>
      `${item.nome} ${item.email} ${item.papel}`
        .toLowerCase()
        .includes(term)
    );
  }, [users, search]);

  const handleRemove = async target => {
    if (!activeOrganization?.id || !target?.vinculo_id) return;

    setRemovingId(target.id);

    try {
      const { error } = await supabase
        .from('organizacao_usuarios')
        .delete()
        .eq('id', target.vinculo_id)
        .eq('organizacao_id', activeOrganization.id);

      if (error) throw error;

      toast({
        title: 'Acesso removido',
        description: 'O usuário foi desvinculado desta organização.',
        className: 'bg-green-500 text-white border-none'
      });

      await fetchUsers();
    } catch (error) {
      toast({
        title: 'Erro ao remover acesso',
        description: error.message,
        variant: 'destructive'
      });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="dark-pessoal space-y-4">
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card/70 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[hsl(var(--neon-pessoal)/.20)] bg-[hsl(var(--neon-pessoal)/.08)]">
            <Users className="h-5 w-5 text-[hsl(var(--neon-pessoal))]" />
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[.2em] text-[hsl(var(--neon-pessoal))]">
              Administração
            </p>
            <h1 className="text-2xl font-bold">Gerenciar Usuários</h1>
            <p className="text-sm text-muted-foreground">
              {activeOrganization?.nome || 'Organização não selecionada'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={fetchUsers} disabled={loading}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Atualizar
          </Button>

          <Button
            onClick={() => navigate('/pessoal/dashboard/admin/criar-usuario')}
            className="bg-[hsl(var(--neon-pessoal))] text-slate-950 hover:opacity-90"
          >
            <UserPlus className="mr-2 h-4 w-4" />
            Novo Usuário
          </Button>
        </div>
      </div>

      <Card className="border-border bg-card/80">
        <CardContent className="p-4">
          <div className="relative max-w-lg">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Pesquisar por nome, e-mail ou papel..."
              className="bg-input pl-9"
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-border bg-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">
              Usuários vinculados
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-[hsl(var(--neon-pessoal))]">
              {users.length}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">
              Resultado da pesquisa
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{filteredUsers.length}</p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border bg-card">
        <CardHeader>
          <CardTitle className="text-lg text-[hsl(var(--neon-pessoal))]">
            Usuários da organização
          </CardTitle>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="p-4 text-left">Nome</th>
                  <th className="p-4 text-left">E-mail</th>
                  <th className="p-4 text-left">Papel</th>
                  <th className="p-4 text-right">Ações</th>
                </tr>
              </thead>

              <tbody>
                {loading || organizationLoading ? (
                  <tr>
                    <td colSpan={4} className="p-12 text-center text-muted-foreground">
                      <Loader2 className="mx-auto mb-2 h-7 w-7 animate-spin" />
                      Carregando usuários...
                    </td>
                  </tr>
                ) : !activeOrganization ? (
                  <tr>
                    <td colSpan={4} className="p-12 text-center text-muted-foreground">
                      Selecione uma organização para visualizar os usuários.
                    </td>
                  </tr>
                ) : !filteredUsers.length ? (
                  <tr>
                    <td colSpan={4} className="p-12 text-center text-muted-foreground">
                      Nenhum usuário encontrado.
                    </td>
                  </tr>
                ) : filteredUsers.map(item => (
                  <tr
                    key={item.vinculo_id}
                    className="border-b border-border last:border-0 hover:bg-muted/20"
                  >
                    <td className="p-4 font-medium">
                      {item.nome || 'Nome não informado'}
                    </td>

                    <td className="p-4">
                      {item.email || 'E-mail não informado'}
                    </td>

                    <td className="p-4">
                      <Badge variant="outline" className="capitalize">
                        {item.papel || 'usuario'}
                      </Badge>
                    </td>

                    <td className="p-4 text-right">
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={removingId === item.id || item.id === user?.id}
                            className="text-red-400 hover:bg-red-500/10 hover:text-red-300"
                            title="Remover acesso desta organização"
                          >
                            {removingId === item.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <UserMinus className="h-4 w-4" />
                            )}
                          </Button>
                        </AlertDialogTrigger>

                        <AlertDialogContent className="dark-pessoal border-border bg-card">
                          <AlertDialogHeader>
                            <AlertDialogTitle className="text-red-400">
                              Remover acesso à organização?
                            </AlertDialogTitle>

                            <AlertDialogDescription>
                              O usuário {item.nome || item.email} perderá o acesso à organização
                              {` ${activeOrganization.nome}`}. A conta global e os dados dele
                              em outras organizações serão preservados.
                            </AlertDialogDescription>
                          </AlertDialogHeader>

                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleRemove(item)}
                              className="bg-red-600 text-white hover:bg-red-700"
                            >
                              Remover acesso
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default GerenciarUsuarios;


