import React from 'react';
import { motion } from 'framer-motion';
import {
  User, Printer, Church, Gamepad2, Scissors, Store,
  LogOut, Zap, ShieldCheck
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { Button } from '@/components/ui/button';

const modules = [
  {
    title: 'Finanças Pessoais',
    description: 'Gestão de finanças, metas e investimentos.',
    icon: User,
    path: '/pessoal/dashboard',
    key: 'pessoal',
    color: 'var(--neon-blue)'
  },
  {
    title: 'LM Impressões',
    description: 'Controle de serviços, estoque e clientes.',
    icon: Printer,
    path: '/lm-impressoes/dashboard',
    key: 'lm-impressoes',
    color: 'var(--neon-cyan)'
  },
  {
    title: 'Igreja',
    description: 'Tesouraria, secretaria e gestão de membros.',
    icon: Church,
    path: '/igreja',
    key: 'igreja',
    color: 'var(--neon-gold)'
  },
  {
    title: 'Entretenimento',
    description: 'Gestão de partidas e estatísticas esportivas.',
    icon: Gamepad2,
    path: '/entretenimento/dashboard',
    key: 'entretenimento',
    color: 'var(--neon-orange)'
  },
  {
    title: 'Barbearia Brothers',
    description: 'Agenda, clientes, serviços e finanças.',
    icon: Scissors,
    path: '/barbearia/dashboard',
    key: 'barbearia',
    color: 'var(--neon-gold)'
  },
  {
    title: 'Comercial',
    description: 'Vendas, clientes, fornecedores e despesas.',
    icon: Store,
    path: '/comercial/dashboard',
    key: 'comercial',
    color: 'var(--neon-comercial)'
  }
];

export default function ModuleSelectionScreen() {
  const {
    signOut,
    organizations,
    activeOrganization,
    selectOrganization,
    organizationModules,
    organizationLoading
  } = useAuth();

  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const normalize = value =>
    String(value || '').toLowerCase().replaceAll('_', '-');

  const allowed = modules.filter(mod =>
    activeOrganization &&
    organizationModules.some(item =>
      normalize(item.modulo_key) === normalize(mod.key) &&
      item.ativo === true
    )
  );

  return (
    <>
      <Helmet>
        <title>Seleção de Módulos - Sistema Empresarial</title>
      </Helmet>

      <main className="relative min-h-screen overflow-hidden bg-[#070B12] px-5 py-8 text-white sm:px-8">
        <div className="relative z-10 mx-auto flex min-h-[calc(100vh-4rem)] max-w-7xl flex-col">
          <div className="flex justify-end">
            <Button variant="outline" onClick={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" />
              Sair
            </Button>
          </div>

          <section className="flex flex-1 flex-col items-center justify-center py-10">
            <Zap className="mb-6 h-16 w-16 text-[hsl(var(--neon-cyan))]" />

            <p className="text-xs font-semibold uppercase tracking-[.35em] text-[hsl(var(--neon-cyan))]">
              SISTEMA EMPRESARIAL
            </p>

            <h1 className="mt-2 text-center text-4xl font-black">
              Selecione um Módulo
            </h1>

            {organizations.length > 1 && (
              <div className="mt-6 w-full max-w-sm">
                <label className="mb-2 block text-sm text-white/70">
                  Organização ativa
                </label>

                <select
                  value={activeOrganization?.id || ''}
                  onChange={event => selectOrganization(event.target.value)}
                  disabled={organizationLoading}
                  className="w-full rounded-xl border border-white/20 bg-[#111827] p-3 text-white"
                >
                  <option value="" disabled>
                    Selecione uma organização
                  </option>

                  {organizations.map(org => (
                    <option key={org.id} value={org.id}>
                      {org.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {activeOrganization && (
              <p className="mt-4 text-sm text-white/60">
                Organização: {activeOrganization.nome}
              </p>
            )}

            {organizationLoading ? (
              <p className="mt-10 text-white/60">
                Carregando acessos...
              </p>
            ) : organizations.length === 0 ? (
              <div className="mt-10 rounded-2xl border border-red-500/25 bg-red-500/10 p-8 text-center">
                <h2 className="text-xl font-bold">Nenhuma organização vinculada</h2>
                <p className="mt-2 text-sm text-white/60">
                  Sua conta ainda não possui vínculo ativo com uma organização.
                  Solicite ao administrador que configure seu acesso.
                </p>
              </div>
            ) : !activeOrganization ? (
              <p className="mt-10 text-center text-white/60">
                Selecione uma organização para continuar.
              </p>
            ) : allowed.length === 0 ? (
              <div className="mt-10 rounded-2xl border border-red-500/25 bg-red-500/10 p-8 text-center">
                <h2 className="text-xl font-bold">Acesso Restrito</h2>
                <p className="mt-2 text-sm text-white/60">
                  Nenhum módulo está habilitado para esta organização.
                </p>
              </div>
            ) : (
              <div className="mt-10 grid w-full max-w-6xl grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {allowed.map((mod, index) => {
                  const Icon = mod.icon;
                  const color = `hsl(${mod.color})`;

                  return (
                    <motion.div
                      key={mod.key}
                      initial={{ opacity: 0, y: 18 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.08 }}
                    >
                      <Link to={mod.path} className="group block h-full rounded-2xl">
                        <div className="flex h-full min-h-[250px] flex-col rounded-2xl border border-white/10 bg-[hsl(var(--card-bg))]/80 p-6 transition hover:bg-white/[.05]">
                          <Icon className="mb-6 h-12 w-12" style={{ color }} />

                          <p
                            className="text-[10px] font-semibold uppercase tracking-widest"
                            style={{ color }}
                          >
                            MÓDULO
                          </p>

                          <h2 className="mt-2 text-2xl font-bold">
                            {mod.title}
                          </h2>

                          <p className="mt-2 flex-1 text-sm text-white/55">
                            {mod.description}
                          </p>

                          <p className="mt-6 font-bold" style={{ color }}>
                            Acessar →
                          </p>
                        </div>
                      </Link>
                    </motion.div>
                  );
                })}
              </div>
            )}

            <div className="mt-10 flex gap-6 text-xs text-white/35">
              <span>
                <ShieldCheck className="mr-1 inline h-4 w-4" />
                Acesso seguro
              </span>
              <span>
                <Zap className="mr-1 inline h-4 w-4" />
                Sistema integrado
              </span>
            </div>
          </section>

          <p className="text-center text-xs text-white/25">
            Sistema Empresarial • Gestão Integrada
          </p>
        </div>
      </main>
    </>
  );
}

