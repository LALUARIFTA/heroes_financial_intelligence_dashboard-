export const DEFAULT_STATE = {
  activeTab: 'dashboard',
  dateRange: '30d',
  dateRangeLabel: 'Apr 24, 2026 - May 28, 2026',
  revPeriod: 'monthly',
  analyticsRange: '30d',
  cashflowHorizon: 'monthly',
  crossFilter: { month: null, category: null, provider: null },
  notifications: [
    { id: 'n1', title: 'Stripe Payout Cleared', desc: '+$15,580.00 settled into Operating Account', time: '12m ago', read: false, type: 'success' },
    { id: 'n2', title: 'Monthly Margin Up +12.8%', desc: 'Operating margin reached 85% across Q2', time: '2h ago', read: false, type: 'info' },
    { id: 'n3', title: 'PayPal Vendor Settlement', desc: '-$20,580.00 scheduled transfer completed', time: '5h ago', read: false, type: 'warning' },
    { id: 'n4', title: 'OpenAI Demo Integration', desc: 'Sample alert for the simulated integration', time: '1d ago', read: true, type: 'info' }
  ],
  connectedTools: [
    { id: 'tool-openai', name: 'OpenAI', subtitle: 'Models & AI assistants', icon: 'openai', enabled: true },
    { id: 'tool-stripe', name: 'Stripe', subtitle: 'Models & AI assistants', icon: 'stripe', enabled: false },
    { id: 'tool-paypal', name: 'PayPal', subtitle: 'Models & AI assistants', icon: 'paypal', enabled: false },
    { id: 'tool-google', name: 'Google', subtitle: 'Models & AI assistants', icon: 'google', enabled: false }
  ],
  transactions: [
    { id: 'tx-101', name: 'Stripe', category: 'Revenue', type: 'Revenue', amount: 15580.00, date: '2026-08-10', month: 'Aug', status: 'Completed', icon: 'stripe', avatarUrl: '', notes: 'Enterprise SaaS subscription settlement batch #408' },
    { id: 'tx-102', name: 'PayPal', category: 'Expense', type: 'Expense', amount: 4250.00, date: '2026-08-10', month: 'Aug', status: 'Completed', icon: 'paypal', avatarUrl: '', notes: 'Global contractor & cloud payout' },
    { id: 'tx-103', name: 'Amazon', category: 'Revenue', type: 'Revenue', amount: 15580.00, date: '2026-08-10', month: 'Aug', status: 'Completed', icon: 'amazon', avatarUrl: '', notes: 'AWS Marketplace partner distribution' },
    { id: 'tx-104', name: 'Dribbble', category: 'Revenue', type: 'Revenue', amount: 15580.00, date: '2026-08-10', month: 'Aug', status: 'Completed', icon: 'dribbble', avatarUrl: '', notes: 'Design systems & licensing royalties' },
    { id: 'tx-105', name: 'Stripe', category: 'Revenue', type: 'Revenue', amount: 14218.26, date: '2026-07-22', month: 'Jul', status: 'Completed', icon: 'stripe', avatarUrl: '', notes: 'Annual enterprise plan renewals' },
    { id: 'tx-106', name: 'Google Cloud', category: 'Expense', type: 'Expense', amount: 2840.00, date: '2026-07-18', month: 'Jul', status: 'Completed', icon: 'google', avatarUrl: '', notes: 'Production Kubernetes & BigQuery cluster' },
    { id: 'tx-107', name: 'OpenAI', category: 'Expense', type: 'Expense', amount: 1120.00, date: '2026-06-29', month: 'Jun', status: 'Pending', icon: 'openai', avatarUrl: '', notes: 'API token usage for Heroes AI Copilot' },
    { id: 'tx-108', name: 'Amazon', category: 'Revenue', type: 'Revenue', amount: 17500.00, date: '2026-05-15', month: 'May', status: 'Completed', icon: 'amazon', avatarUrl: '', notes: 'B2B API marketplace revenue share' },
    { id: 'tx-109', name: 'PayPal', category: 'Expense', type: 'Expense', amount: 942.00, date: '2026-04-12', month: 'Apr', status: 'Completed', icon: 'paypal', avatarUrl: '', notes: 'Quarterly software seats & compliance' }
  ],
  analyticsStreams: [
    { id: 'st-201', name: 'Heroes Enterprise SaaS', category: 'Subscriptions', mrr: 42800, target: 45000, growth: 14.2, status: 'On Track', owner: 'Nadia Kusuma', notes: 'Core B2B treasury dashboard tier' },
    { id: 'st-202', name: 'API Usage & Metering', category: 'API Billing', mrr: 18450, target: 20000, growth: 18.6, status: 'Accelerating', owner: 'Raka Pratama', notes: 'Pay-as-you-go fintech webhook engine' },
    { id: 'st-203', name: 'Marketplace Royalties', category: 'Partnerships', mrr: 11200, target: 12000, growth: 9.4, status: 'On Track', owner: 'Sinta Dewi', notes: 'AWS & Stripe App Marketplace rev-share' },
    { id: 'st-204', name: 'AI Copilot Pro Add-on', category: 'AI Add-ons', mrr: 8920, target: 10000, growth: 24.5, status: 'Accelerating', owner: 'Nadia Kusuma', notes: 'Automated forecasting & anomaly alerts' },
    { id: 'st-205', name: 'Advisory & Onboarding', category: 'Services', mrr: 4100, target: 6000, growth: -2.1, status: 'Needs Review', owner: 'Dimas Arya', notes: 'White-glove migration packages' }
  ],
  cashflows: [
    { id: 'cf-301', account: 'Primary Operating Vault', flowType: 'Inflow', category: 'Operating', amount: 64500, schedule: 'Monthly · 1st', status: 'Active', institution: 'Mercury Treasury', notes: 'Main SaaS receivables sweep' },
    { id: 'cf-302', account: 'Engineering & Payroll Run', flowType: 'Outflow', category: 'Operating', amount: 24800, schedule: 'Bi-weekly', status: 'Active', institution: 'Deel Global', notes: 'Core product & engineering payroll' },
    { id: 'cf-303', account: 'Cloud Infrastructure Reserve', flowType: 'Outflow', category: 'Operating', amount: 6400, schedule: 'Monthly · 15th', status: 'Active', institution: 'Google Cloud', notes: 'Multi-region compute & storage' },
    { id: 'cf-304', account: 'Treasury Yield T-Bills', flowType: 'Inflow', category: 'Investing', amount: 12450, schedule: 'Quarterly', status: 'Active', institution: 'J.P. Morgan Private', notes: '4.9% APY short-duration yield' },
    { id: 'cf-305', account: 'Series A Growth Credit Line', flowType: 'Inflow', category: 'Financing', amount: 35000, schedule: 'On Demand', status: 'Paused', institution: 'Silicon Valley Bridge', notes: 'Standby working capital facility' },
    { id: 'cf-306', account: 'Marketing & Growth Ads', flowType: 'Outflow', category: 'Operating', amount: 5200, schedule: 'Weekly', status: 'Active', institution: 'Stripe Corporate Card', notes: 'Performance acquisition campaigns' }
  ]
};
