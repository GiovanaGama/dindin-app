import { Route, Routes } from 'react-router';
import { Account } from './screens/Account';
import { Partner } from './screens/Partner';
import { Categories } from './screens/Categories';
import { AccountValues } from './screens/AccountValues';
import { Banks, UpdateData } from './screens/Banks';
import { MoneyForm } from './screens/MoneyForm';
import { ReserveForm } from './screens/ReserveForm';
import { Reserves } from './screens/Reserves';
import { Bill } from './screens/Bill';
import { Caixinhas } from './screens/Caixinhas';
import { InstallmentForm } from './screens/InstallmentForm';
import { Installments } from './screens/Installments';
import { Home } from './screens/Home';
import { TabBar } from './ui/TabBar';
import { Transactions } from './screens/Transactions';
import { TxDetail } from './screens/TxDetail';
import { ExtraIncome } from './screens/ExtraIncome';
import { ExtraIncomeForm } from './screens/ExtraIncomeForm';

export function App() {
  return (
    <div className="scr">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/cartao" element={<Bill />} />
        <Route path="/cartao/:id" element={<Bill />} />
        <Route path="/transacoes" element={<Transactions />} />
        <Route path="/transacoes/:id" element={<TxDetail />} />
        <Route path="/conta" element={<Account />} />
        <Route path="/renda" element={<AccountValues />} />
        <Route path="/conta/valores" element={<AccountValues />} />
        <Route path="/conta/parceiro" element={<Partner />} />
        <Route path="/conta/renda/:id" element={<MoneyForm kind="renda" />} />
        <Route path="/conta/fixa/:id" element={<MoneyForm kind="fixa" />} />
        <Route path="/reservas" element={<Reserves />} />
        <Route path="/reservas/:id" element={<ReserveForm />} />
        <Route path="/parcelamentos" element={<Installments />} />
        <Route path="/parcelamentos/novo" element={<InstallmentForm />} />
        <Route path="/parcelamentos/editar" element={<InstallmentForm />} />
        <Route path="/caixinhas" element={<Caixinhas />} />
        <Route path="/mais" element={<Banks />} />
        <Route path="/atualizar-dados" element={<UpdateData />} />
        <Route path="/categorias" element={<Categories />} />
        <Route path="/renda-extra" element={<ExtraIncome />} />
        <Route path="/renda-extra/:id" element={<ExtraIncomeForm />} />
        <Route path="*" element={<Home />} />
      </Routes>
      <TabBar />
    </div>
  );
}
