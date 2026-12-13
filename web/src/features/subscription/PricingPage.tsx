import { useState, useEffect } from 'react'
import { getPlans, getSubscription, checkoutSubscription, cancelSubscription, getAuthToken, type Plan, type Subscription } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { PageLoading } from '@/components/ui'

export function PricingPage() {
  const { t } = useI18n()
  const [plans, setPlans] = useState<Plan[]>([])
  const [subscription, setSubscription] = useState<Subscription | null>(null)
  const [loading, setLoading] = useState(true)
  const [processing, setProcessing] = useState(false)

  useEffect(() => {
    async function loadData() {
      try {
        setPlans(await getPlans())
        // Plans are public; the current subscription needs a signed-in user.
        if (getAuthToken()) setSubscription(await getSubscription())
      } catch (error) {
        console.error('Failed to load subscription data:', error)
      } finally {
        setLoading(false)
      }
    }
    loadData()
  }, [])

  const handleCheckout = async (planId: number) => {
    setProcessing(true)
    try {
      const newSub = await checkoutSubscription(planId)
      setSubscription(newSub)
    } catch (error) {
      console.error('Checkout failed:', error)
      alert('Checkout failed. Please try again.')
    } finally {
      setProcessing(false)
    }
  }

  const handleCancel = async () => {
    if (!confirm(t('cancelConfirm'))) return
    setProcessing(true)
    try {
      const cancelledSub = await cancelSubscription()
      setSubscription(cancelledSub)
    } catch (error) {
      console.error('Cancel failed:', error)
      alert('Cancel failed. Please try again.')
    } finally {
      setProcessing(false)
    }
  }

  if (loading) {
    return <PageLoading label="Loading pricing..." />
  }

  const currentPlanName = subscription?.plan.name || 'free'

  return (
    <div className="max-w-6xl mx-auto p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">{t('navPricing')}</h1>
        {subscription && subscription.status === 'active' && (
          <div className="flex items-center gap-4 text-sm">
            <span className="text-ink-muted">{t('currentPlan')}: </span>
            <span className="font-semibold">
              {subscription.plan.display_name} ({t('subscription')} {t('active').toLowerCase()})
            </span>
            {subscription.plan.name === 'pro' && (
              <button
                onClick={handleCancel}
                disabled={processing}
                className="text-danger disabled:opacity-50"
              >
                {t('cancelSubscription')}
              </button>
            )}
          </div>
        )}
      </div>

      {plans.length === 0 && (
        <p className="text-ink-muted">Plans are not available right now. You can still use the free apps.</p>
      )}

      <div className="grid md:grid-cols-2 gap-8">
        {plans.map((plan) => {
          const isCurrentPlan = currentPlanName === plan.name
          const isPro = plan.name === 'pro'

          return (
            <div
              key={plan.id}
              className={`border rounded-lg p-6 ${
                isPro ? 'border-accent bg-card shadow-lg' : 'border-line bg-card'
              }`}
            >
              <div className="mb-4">
                <h2 className="text-2xl font-bold mb-2">{plan.display_name}</h2>
                <div className="text-4xl font-bold mb-1">
                  ${(plan.price_monthly / 100).toFixed(2)}
                  <span className="text-lg font-normal text-ink-muted">{t('perMonth')}</span>
                </div>
                <p className="text-ink-muted">{t('monthly')}</p>
              </div>

              <ul className="mb-6 space-y-2">
                {plan.features.map((feature, index) => (
                  <li key={index} className="flex items-start">
                    <span className="text-success mr-2">✓</span>
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <button
                onClick={() => handleCheckout(plan.id)}
                disabled={processing || isCurrentPlan}
                className={`w-full py-3 px-4 rounded-lg font-semibold ${
                  isPro
                    ? 'bg-accent text-accent-contrast hover:bg-accent-strong'
                    : 'bg-sunken text-ink-strong'
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {isCurrentPlan
                  ? t('currentPlan')
                  : isPro
                  ? t('getPro')
                  : t('startFreeTrial')}
              </button>

              {isPro && !isCurrentPlan && (
                <p className="text-xs text-ink-muted mt-2 text-center">
                  Demo checkout: no payment required
                </p>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
