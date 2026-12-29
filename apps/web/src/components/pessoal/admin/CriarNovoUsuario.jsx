import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserPlus, Save, X, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { createUserWithModules } from '@/lib/adminUtils';
import { verifyUserSystemStatus } from '@/lib/userVerificationUtils';
import { normalizeEmail } from '@/lib/normalizeEmail';

const CriarNovoUsuario = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { organizations, organizationLoading } = useAuth();

  const [form, setForm] = useState({
    nome: '',
    email: '',
    password: '',
    confirmPassword: '',
    organizationId: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const adminOrganizations = organizations.filter(org =>
    ['admin', 'proprietario'].includes(
      String(org.papel || '').toLowerCase()
    )
  );

  const update = (field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setError('');
  };

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!form.nome.trim()) return setError('Informe o nome completo.');
    if (!form.email.includes('@')) return setError('Informe um e-mail válido.');
    if (form.password.length < 6) return setError('A senha deve ter pelo menos 6 caracteres.');
    if (form.password !== form.confirmPassword) return setError('As senhas não coincidem.');
    if (!form.organizationId) return setError('Selecione uma organização.');

    setLoading(true);

    try {
      const email = normalizeEmail(form.email);
      const status = await verifyUserSystemStatus(email);

      if (status.existsInSystemTable) {
        throw new Error('Este e-mail já está cadastrado no sistema.');
      }

      await createUserWithModules(
        email,
        form.password,
        form.organizationId,
        form.nome.trim(),
        {}
      );

      setSuccess(`Usuário ${form.nome.trim()} criado com sucesso!`);
      toast({
        title: 'Usuário cadastrado!',
        description: 'O usuário foi vinculado à organização selecionada.',
        className: 'bg-green-500 text-white border-none'
      });

      setTimeout(() => {
        navigate('/pessoal/dashboard/admin/gerenciar-usuarios');
      }, 1800);
    } catch (err) {
      const message = err.message || 'Erro ao criar usuário.';
      setError(
        message.includes('already registered') ||
        message.includes('unique constraint')
          ? 'Este e-mail já está em uso.'
          : message
      );
      toast({
        title: 'Falha na criação',
        description: message,
        variant: 'destructive'
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dark-pessoal mx-auto max-w-3xl space-y-4">
      <div className="flex items-center gap-4 rounded-xl border border-border bg-card/70 p-5">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[hsl(var(--neon-pessoal)/.20)] bg-[hsl(var(--neon-pessoal)/.08)]">
          <UserPlus className="h-5 w-5 text-[hsl(var(--neon-pessoal))]" />
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[.2em] text-[hsl(var(--neon-pessoal))]">
            Administração
          </p>
          <h1 className="text-2xl font-bold">Criar Novo Usuário</h1>
          <p className="text-sm text-muted-foreground">
            Cadastre o usuário e vincule-o a uma organização.
          </p>
        </div>
      </div>

      <Card className="border-border bg-card">
        <form onSubmit={handleSubmit}>
          <CardHeader className="border-b border-border/50">
            <CardTitle>Dados do Usuário</CardTitle>
            <CardDescription>
              O acesso aos módulos seguirá a configuração da organização.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5 p-5">
            {error && (
              <div className="flex gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                <AlertCircle className="h-5 w-5 shrink-0" />
                {error}
              </div>
            )}

            {success && (
              <div className="flex gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-400">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                {success}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="nome">Nome completo</Label>
              <Input
                id="nome"
                value={form.nome}
                onChange={e => update('nome', e.target.value)}
                placeholder="Nome completo do usuário"
                required
                disabled={loading || !!success}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                value={form.email}
                onChange={e => update('email', e.target.value)}
                placeholder="usuario@exemplo.com"
                required
                disabled={loading || !!success}
              />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="password">Senha</Label>
                <Input
                  id="password"
                  type="password"
                  value={form.password}
                  onChange={e => update('password', e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  required
                  disabled={loading || !!success}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirmar senha</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  value={form.confirmPassword}
                  onChange={e => update('confirmPassword', e.target.value)}
                  placeholder="Repita a senha"
                  required
                  disabled={loading || !!success}
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-border pt-5">
              <Label htmlFor="organization">Organização</Label>
              <select
                id="organization"
                value={form.organizationId}
                onChange={e => update('organizationId', e.target.value)}
                disabled={loading || !!success || organizationLoading}
                required
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">
                  {organizationLoading ? 'Carregando organizações...' : 'Selecione uma organização'}
                </option>
                {adminOrganizations.map(org => (
                  <option key={org.id} value={org.id}>
                    {org.nome}
                  </option>
                ))}
              </select>

              {!organizationLoading && !adminOrganizations.length && (
                <p className="text-xs text-red-400">
                  Nenhuma organização disponível para administração.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                O usuário será cadastrado nessa organização.
              </p>
            </div>
          </CardContent>

          <CardFooter className="flex justify-between border-t border-border p-5">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/pessoal/dashboard/admin/gerenciar-usuarios')}
              disabled={loading}
            >
              <X className="mr-2 h-4 w-4" />
              Cancelar
            </Button>

            <Button
              type="submit"
              disabled={loading || !!success || organizationLoading || !adminOrganizations.length}
              className="bg-[hsl(var(--neon-pessoal))] text-slate-950 hover:opacity-90"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Salvando...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" />
                  Salvar Usuário
                </>
              )}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
};

export default CriarNovoUsuario;

