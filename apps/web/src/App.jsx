import React, { createContext, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import { MotionConfig } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/SupabaseAuthContext.jsx';
import { useDeviceDetection } from '@/hooks/useDeviceDetection';

import Login from '@/pages/Login.jsx';
import Register from '@/pages/Register.jsx';
import LoadingScreen from '@/pages/LoadingScreen.jsx';
import ModuleSelectionScreen from '@/pages/ModuleSelectionScreen.jsx';
import PessoalDashboard from '@/pages/pessoal/PessoalDashboard.jsx';
import LmImpressoesDashboard from '@/pages/lanhouse/LmImpressoesDashboard.jsx';
import IgrejaDashboard from '@/pages/igreja/IgrejaDashboard.jsx';
import IgrejaSubmoduleSelection from '@/pages/igreja/IgrejaSubmoduleSelection.jsx';
import IgrejaSecretariaDashboard from '@/pages/igreja/secretaria/IgrejaSecretariaDashboard.jsx';
import EntretenimentoDashboardHome from '@/components/entretenimento/EntretenimentoDashboardHome.jsx';
import EntretenimentoDashboard from '@/pages/entretenimento/EntretenimentoDashboard.jsx';
import BarbeariaBrothersDashboard from '@/pages/barbearia/BarbeariaBrothersDashboard.jsx';
import ComercialDashboard from '@/pages/comercial/ComercialDashboard.jsx';
import RelatorioEntradasDespesasPDF from '@/components/igreja/tesouraria/relatorios/RelatorioEntradasDespesasPDF.jsx';

import ErrorBoundary from '@/components/ErrorBoundary.jsx';
import SupabaseErrorBoundary from '@/components/SupabaseErrorBoundary.jsx';
import SupabaseConnectionStatus from '@/components/SupabaseConnectionStatus.jsx';
import PermissionsUpdateNotification from '@/components/PermissionsUpdateNotification.jsx';
import MobileOptimizedLayout from '@/components/MobileOptimizedLayout.jsx';

export const DeviceContext = createContext();

const PrivateRoute = ({
  children,
  adminOnly = false,
  requiredModule = null
}) => {
  const {
    user,
    isAdmin,
    loading,
    organizations,
    activeOrganization,
    organizationLoading,
    canAccessOrganizationModule
  } = useAuth();

  const { toast } = useToast();

  const waiting = !!user && (loading || organizationLoading);

  const moduleDenied =
    !loading &&
    !organizationLoading &&
    !!user &&
    !!requiredModule &&
    (
      !activeOrganization ||
      !organizations.some(org => org.id === activeOrganization.id) ||
      !canAccessOrganizationModule(requiredModule)
    );

  const adminDenied =
    !loading &&
    !!user &&
    adminOnly &&
    !isAdmin;

  useEffect(() => {
    if (!moduleDenied && !adminDenied) return;

    toast({
      title: 'Acesso Restrito',
      description: adminDenied
        ? 'Área exclusiva para administradores.'
        : `Você não tem acesso ao módulo: ${requiredModule}`,
      variant: 'destructive'
    });
  }, [moduleDenied, adminDenied, requiredModule, toast]);

  if (loading || waiting) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-9 w-9 animate-spin text-[hsl(var(--neon-cyan))]" />
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  if (moduleDenied || adminDenied) {
    return <Navigate to="/" replace />;
  }

  return children;
};

function App() {
  const device = useDeviceDetection();

  return (
    <MotionConfig reducedMotion="user">
      <DeviceContext.Provider value={{
        isMobile: device.isMobile,
        isTablet: device.isTablet,
        isDesktop: device.isDesktop,
        deviceType: device.deviceType
      }}>
        <Helmet>
          <title>Sistema Empresarial - Gestão Integrada</title>
          <meta
            name="description"
            content="Sistema empresarial completo com múltiplos módulos de gestão."
          />
        </Helmet>

        <div className="dark min-h-screen bg-gradient-professional text-foreground">
          <SupabaseErrorBoundary>
            <ErrorBoundary>
              <SupabaseConnectionStatus />
              <PermissionsUpdateNotification />

              <MobileOptimizedLayout device={device}>
                <Routes>
                  <Route path="/loading" element={<LoadingScreen />} />
                  <Route path="/login" element={<Login />} />

                  <Route
                    path="/"
                    element={
                      <PrivateRoute>
                        <ModuleSelectionScreen />
                      </PrivateRoute>
                    }
                  />

                  <Route
                    path="/modules"
                    element={
                      <PrivateRoute>
                        <ModuleSelectionScreen />
                      </PrivateRoute>
                    }
                  />

                  <Route
                    path="/register"
                    element={
                      <PrivateRoute adminOnly>
                        <Register />
                      </PrivateRoute>
                    }
                  />

                  <Route
                    path="/pessoal/dashboard/home"
                    element={<Navigate to="/pessoal/dashboard" replace />}
                  />

                  <Route
                    path="/lm-impressoes/dashboard/home"
                    element={<Navigate to="/lm-impressoes/dashboard" replace />}
                  />

                  <Route
                    path="/igreja/tesouraria/home"
                    element={<Navigate to="/igreja/tesouraria" replace />}
                  />

                  <Route
                    path="/pessoal/dashboard/*"
                    element={
                      <PrivateRoute requiredModule="pessoal">
                        <PessoalDashboard />
                      </PrivateRoute>
                    }
                  />

                  <Route
                    path="/lm-impressoes/dashboard/*"
                    element={
                      <PrivateRoute requiredModule="lm-impressoes">
                        <LmImpressoesDashboard />
                      </PrivateRoute>
                    }
                  />

                  <Route
                    path="/barbearia/dashboard/*"
                    element={
                      <PrivateRoute requiredModule="barbearia">
                        <BarbeariaBrothersDashboard />
                      </PrivateRoute>
                    }
                  />

                  <Route
                    path="/comercial/dashboard/*"
                    element={
                      <PrivateRoute requiredModule="comercial">
                        <ComercialDashboard />
                      </PrivateRoute>
                    }
                  />

                  <Route
                    path="/igreja"
                    element={
                      <PrivateRoute requiredModule="igreja">
                        <IgrejaSubmoduleSelection />
                      </PrivateRoute>
                    }
                  />

                  <Route
                    path="/igreja/tesouraria/*"
                    element={
                      <PrivateRoute requiredModule="igreja:tesouraria">
                        <IgrejaDashboard />
                      </PrivateRoute>
                    }
                  />

                  <Route
                    path="/igreja/secretaria/*"
                    element={
                      <PrivateRoute requiredModule="igreja:secretaria">
                        <IgrejaSecretariaDashboard />
                      </PrivateRoute>
                    }
                  />

                  <Route
                    path="/igreja/tesouraria/relatorios/entradas-despesas-pdf"
                    element={
                      <PrivateRoute requiredModule="igreja:tesouraria">
                        <RelatorioEntradasDespesasPDF />
                      </PrivateRoute>
                    }
                  />

                  <Route
                    path="/igreja/relatorios/entradas-despesas-pdf"
                    element={
                      <Navigate
                        to="/igreja/tesouraria/relatorios/entradas-despesas-pdf"
                        replace
                      />
                    }
                  />

                  <Route
                    path="/entretenimento/dashboard/home"
                    element={
                      <PrivateRoute requiredModule="entretenimento">
                        <EntretenimentoDashboardHome />
                      </PrivateRoute>
                    }
                  />

                  <Route
                    path="/entretenimento/dashboard/*"
                    element={
                      <PrivateRoute requiredModule="entretenimento">
                        <EntretenimentoDashboard />
                      </PrivateRoute>
                    }
                  />

                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </MobileOptimizedLayout>
            </ErrorBoundary>
          </SupabaseErrorBoundary>
        </div>
      </DeviceContext.Provider>
    </MotionConfig>
  );
}

export default App;

