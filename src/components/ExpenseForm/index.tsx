import { App, Button, Divider, Flex, Form, Input, Typography } from 'antd'
import { useState, type ReactNode } from 'react'
import { useAppNavigate } from '../../hooks/useAppNavigate'
import { EXPENSE_NOTES_MAX_LENGTH } from '../../db/constants.ts'
import { useLeaveWarning } from '../../hooks/useLeaveWarning'
import { accountService } from '../../services/accountService'
import type { AccountSummary, PaymentMethodInput } from '../../services/accountService/types.ts'
import { currencyService } from '../../services/currencyService'
import { expenseService } from '../../services/expenseService'
import { logService } from '../../services/logService'
import type { CreateExpenseErrors, CreateExpenseInput, PastCategoryChoice } from '../../services/expenseService/types.ts'
import type { GroupDetails } from '../../services/groupService/types.ts'
import { moneyService } from '../../services/moneyService'
import { photoService } from '../../services/photoService'
import type { ReceiptInput } from '../../services/photoService/types.ts'
import { AmountInput } from '../AmountInput'
import { CategoryField } from './CategoryField'
import { NOTES_COUNTER_FROM } from './constants.ts'
import { CurrencyField } from '../CurrencyField'
import { DateField } from '../DateField'
import { ReceiptsField } from '../ReceiptsField'
import { saveFailureFields } from '../ReceiptsField/utils.ts'
import { MerchantField } from './MerchantField'
import { PaymentMethodField } from './PaymentMethodField'
import { SplitField } from './SplitField'
import { splitProblem } from './SplitField/utils.ts'
import type { FormValues } from './types.ts'
import { hasUnsavedInput, recentCurrencyCodes, toFormFields } from './utils.ts'
import { HEADER_TITLE_STYLE } from '../../theme/headerTitle.ts'
import { BackButton } from '../BackButton'
import { dialogLayer } from '../DialogLayer'
import { useConfirm } from '../../hooks/useConfirm'

const { Text, Title } = Typography

const log = logService.scope('expense')

/** What happened to the expense when the form was saved. */
export type SaveOutcome =
  /** It was saved. `message` is shown (none for an edit that changed nothing); `to` is where to go, `leaveTo` by default. */
  | { status: 'saved'; message?: string; to?: string }
  /** Something in the input is wrong; one message per field, shown beside it. */
  | { status: 'invalid'; errors: CreateExpenseErrors }
  /** The expense can no longer be saved here (it was deleted meanwhile): `message` is shown and the user goes to `to`. */
  | { status: 'gone'; message: string; to: string }

type Props = {
  group: GroupDetails
  /** Names the device's photo store, where receipt photos are kept. */
  datasetId: string
  /** The currencies of the user's latest expenses, most recent first. */
  recentCurrencies: string[]
  /** The user's accounts, for the payment method (PRD 4.10); with none the field is left out. */
  accounts: AccountSummary[]
  /**
   * What the user chose before; given only when adding. The description then picks the category as it is typed,
   * until the user picks one themselves (PRD 5.5). Leave out to never pick it.
   */
  pastChoices?: PastCategoryChoice[]
  /** The merchants to suggest in the merchant field, in the order to list them (PRD 5.5). */
  merchants: string[]
  /** The heading, and the title of the browser tab before " · OwnLedger": "Add expense" or "Edit expense". */
  heading: string
  /** What the form has when nothing was entered: leaving asks for confirmation once the form differs from it. */
  initialValues: FormValues
  /** What the form shows at first when that is not `initialValues` (fields carried over from another group); leave out otherwise. */
  startValues?: FormValues
  /** The group the expense is in, under the header: a switcher when adding, a plain label when editing. Given a way to read what has been entered so far. */
  renderGroupPicker: (readValues: () => FormValues) => ReactNode
  /** What "Back" asks when something was entered: its title and text. */
  discardPrompt: { title: string; content: string }
  /** What the Save button at the bottom says ("Add expense", "Save"). */
  saveLabel: string
  /** Where the user goes after saving and when they leave. */
  leaveTo: string
  /** Shown when saving fails unexpectedly. */
  failureMessage: string
  /**
   * Saves what the form holds, with its photos already kept in the photo store; the form removes them again when this does not save.
   * `paymentMethod` is the account the user paid with, or null for none (also when someone else paid): it is the user's own,
   * saved apart from the expense.
   */
  onSave: (input: CreateExpenseInput, paymentMethod: PaymentMethodInput | null) => Promise<SaveOutcome>
}

/**
 * The expense form, for adding an expense and for editing one: what it was
 * for, how much, and when, who paid and how it is split, notes and receipt
 * photos. Saved with the button under the receipts. What differs between the two
 * pages (opening values, group picker, wording, the save itself) is passed in.
 */
export function ExpenseForm({
  group,
  datasetId,
  recentCurrencies,
  accounts,
  pastChoices,
  merchants,
  heading,
  initialValues,
  startValues: carriedValues,
  renderGroupPicker,
  discardPrompt,
  leaveTo,
  failureMessage,
  saveLabel,
  onSave,
}: Props) {
  const [form] = Form.useForm<FormValues>()
  const { message } = App.useApp()
  const confirm = useConfirm()
  const navigate = useAppNavigate()
  const [submitting, setSubmitting] = useState(false)

  const [startValues] = useState<FormValues>(() => ({ keptReceipts: [], ...(carriedValues ?? initialValues) }))
  const currency = Form.useWatch('currency', form) ?? startValues.currency
  const amount = Form.useWatch('amount', form) ?? startValues.amount
  const split = Form.useWatch('split', form) ?? startValues.split
  const keptReceipts = Form.useWatch('keptReceipts', form) ?? startValues.keptReceipts ?? []
  // A cleared account (null) stays cleared: only before the form has a value does the starting one count.
  const watchedAccountId = Form.useWatch('accountId', form)
  const accountId = watchedAccountId === undefined ? (startValues.accountId ?? null) : watchedAccountId
  const charged = Form.useWatch('charged', form) ?? startValues.charged ?? ''
  // The payment method is only for expenses the user paid.
  const you = group.members.find((member) => member.isYou)
  const youPaid = split.paidBy === you?.personId
  const account = accounts.find((option) => option.id === accountId)
  const askCharged = youPaid && account !== undefined && account.currency !== currency
  const amountMinor = moneyService.toMinor(amount, currency)
  // Shown under the split as soon as it stops adding up, for example after the
  // amount changed under exact amounts. Saving refuses it too.
  const liveSplitProblem = splitProblem(amountMinor, split, group.members)

  const hasInput = hasUnsavedInput(Form.useWatch([], form), initialValues)
  useLeaveWarning(hasInput)

  function leave(to: string = leaveTo) {
    navigate(to, { direction: 'back' })
  }

  function handleLeave() {
    if (!hasInput) {
      leave()
      return
    }
    confirm({
      // In the layer that stays in front while the page changes after it (`dialogLayer`).
      getContainer: dialogLayer,
      title: discardPrompt.title,
      content: discardPrompt.content,
      okText: 'Discard',
      okButtonProps: { danger: true },
      cancelText: 'Keep editing',
      onOk: () => leave(),
    })
  }

  async function handleFinish(values: FormValues) {
    setSubmitting(true)
    const photos = photoService.open(datasetId)
    let added: ReceiptInput[] = []
    let step: 'photos' | 'save' = 'photos'
    try {
      // The new photos are kept first, so the expense never points at a photo
      // that is not there; they are removed again if the expense is not saved.
      added = await photoService.storeReceipts(photos, values.receipts)
      step = 'save'
      const outcome = await onSave(
        {
          description: values.description,
          category: values.category,
          amountMinor: moneyService.toMinor(values.amount, values.currency),
          currency: values.currency,
          date: values.date,
          notes: values.notes,
          merchant: values.merchant,
          paidBy: values.split.paidBy,
          split: { method: values.split.method, values: values.split.values },
          receipts: [...(values.keptReceipts ?? []), ...added],
        },
        paymentMethodOf(values),
      )

      // Every problem is shown at once, each beside its own field.
      form.setFields(toFormFields(outcome.status === 'invalid' ? outcome.errors : {}))
      if (outcome.status === 'invalid') {
        await photoService.removeReceipts(photos, added.map((receipt) => receipt.id))
        return
      }
      if (outcome.status === 'gone') {
        await photoService.removeReceipts(photos, added.map((receipt) => receipt.id))
        message.error(outcome.message)
        leave(outcome.to)
        return
      }

      if (outcome.message) message.success(outcome.message)
      leave(outcome.to)
    } catch (error) {
      log.error('Saving the expense form failed', {
        groupId: group.id,
        ...saveFailureFields(step, values.receipts),
        ...logService.errorFields(error),
      })
      await photoService
        .removeReceipts(photos, added.map((receipt) => receipt.id))
        .catch(() => undefined)
      message.error(failureMessage)
    } finally {
      setSubmitting(false)
    }
  }

  /** The account the user paid with, and what it was debited when its currency differs from the expense's. */
  function paymentMethodOf(values: FormValues): PaymentMethodInput | null {
    // Only the payer has one: when someone else paid, saving takes away what this device had.
    if (!youPaid) return null
    const chosen = accounts.find((option) => option.id === values.accountId)
    if (!chosen) return null
    const differs = chosen.currency !== values.currency
    return { accountId: chosen.id, chargedMinor: differs ? moneyService.toMinor(values.charged ?? '', chosen.currency) : null }
  }

  function handleValuesChange(changed: Partial<FormValues>, all: FormValues) {
    // A message disappears as soon as its field is edited. The split is
    // checked against the amount, so a new amount or currency clears its
    // message too; it comes back at once if the split still does not add up.
    const fields = Object.keys(changed).filter((name) => name !== 'keptReceipts') as (keyof FormValues)[]
    if (changed.keptReceipts) fields.push('receipts')
    if (changed.amount !== undefined || changed.currency) fields.push('split')
    form.setFields(fields.map((name) => ({ name, errors: [] })))

    // The amount keeps to the decimals of the new currency.
    if (changed.currency) {
      form.setFieldValue('amount', moneyService.convertInput(all.amount, changed.currency))
    }

    // The category follows the description until the user picks one: a similar past choice, else the keywords.
    // Nothing that fits (or an empty description) puts the default back, so an earlier keystroke's pick ("batter" is
    // close to "butter") does not stay once the word is finished ("battery").
    if (changed.category !== undefined) {
      form.setFieldValue('categoryChosen', true)
    } else if (pastChoices && changed.description !== undefined && !all.categoryChosen) {
      const suggestion = changed.description.trim() ? expenseService.suggestCategory(changed.description, pastChoices) : null
      form.setFieldValue('category', suggestion ?? expenseService.defaultCategory)
    }

    // The payment method is only for the user's own payments: it starts again if someone else pays and the user takes over.
    if (changed.split && changed.split.paidBy !== you?.personId) {
      form.setFieldsValue({ accountId: null, charged: '' })
    }
    // What the account was debited is in the account's currency: another account starts it again, and when the
    // account and the expense end up in one currency there is nothing to enter.
    const chosen = accounts.find((option) => option.id === all.accountId)
    if (changed.accountId !== undefined || (changed.currency && chosen?.currency === changed.currency)) {
      form.setFieldValue('charged', '')
    }
  }

  function renderHeader() {
    return (
      // Comes in from the top when the page opens from the group page's pill (PRD 5.16).
      <Flex align="center" gap={8} data-vt="header" style={{ marginBottom: 16 }}>
        <BackButton onClick={handleLeave} />
        <Title level={3} style={HEADER_TITLE_STYLE}>
          {heading}
        </Title>
      </Flex>
    )
  }

  function renderActions() {
    return (
      <Flex justify="flex-end" gap={8} style={{ marginTop: 16 }}>
        <Button onClick={handleLeave}>Cancel</Button>
        <Button type="primary" htmlType="submit" loading={submitting}>
          {saveLabel}
        </Button>
      </Flex>
    )
  }

  function renderWhatAndHowMuch() {
    return (
      <>
        <Flex align="flex-start" gap={12}>
          <Form.Item name="category" style={{ marginBottom: 16 }}>
            <CategoryField />
          </Form.Item>
          <Form.Item name="description" style={{ flex: 1, minWidth: 0, marginBottom: 16 }}>
            <Input
              aria-label="Description"
              placeholder="Enter a description"
              autoComplete="off"
            />
          </Form.Item>
        </Flex>
        <Flex align="flex-start" gap={12}>
          <Form.Item name="currency" style={{ marginBottom: 16 }}>
            <CurrencyField recentCodes={recentCurrencyCodes(group.defaultCurrency, recentCurrencies)} />
          </Form.Item>
          <Form.Item name="amount" style={{ flex: 1, minWidth: 0, marginBottom: 16 }}>
            <AmountInput currency={currency} />
          </Form.Item>
        </Flex>
      </>
    )
  }

  function renderCharged(account: AccountSummary) {
    const chargedMinor = moneyService.toMinor(charged, account.currency)
    const rate = chargedMinor && amountMinor ? accountService.rateLine({ amountMinor, currency }, { minor: chargedMinor, currency: account.currency }) : null
    const symbolOf = (code: string) => currencyService.symbol(code, navigator.language) ?? code
    return (
      <Form.Item
        name="charged"
        style={{ marginBottom: 16 }}
        extra={
          rate
            ? rate
            : account.kind === 'card'
              ? 'Optional. Without it, this expense is not counted toward the card\'s spend.'
              : 'Optional.'
        }
      >
        <AmountInput
          currency={account.currency}
          large={false}
          align="start"
          label="Charged to the account"
          prefix={symbolOf(account.currency)}
        />
      </Form.Item>
    )
  }

  /** The row for an expense someone else paid: switched off, with the reason as a tip and a note under it. */
  function renderSwitchedOffPaymentMethod() {
    const reason = 'Only the person who paid can add a payment method.'
    return (
      <Form.Item
        name="accountId"
        style={{ marginBottom: 16 }}
        extra={account ? `${reason} Saving removes this one.` : reason}
      >
        <PaymentMethodField accounts={accounts} userId={you?.personId ?? ''} disabledReason={reason} />
      </Form.Item>
    )
  }

  function renderPaymentMethod() {
    if (!youPaid) return renderSwitchedOffPaymentMethod()
    return (
      <>
        <Form.Item name="accountId" style={{ marginBottom: 16 }}>
          <PaymentMethodField accounts={accounts} userId={you?.personId ?? ''} />
        </Form.Item>
        {askCharged && account && (
          <>
            <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
              Charged to the account
            </Text>
            {renderCharged(account)}
          </>
        )}
      </>
    )
  }

  function renderDetails() {
    return (
      <>
        {renderPaymentMethod()}
        <Form.Item name="merchant" style={{ marginBottom: 16 }}>
          <MerchantField merchants={merchants} />
        </Form.Item>
        <Form.Item name="date" style={{ marginBottom: 16 }}>
          <DateField />
        </Form.Item>
        <Form.Item name="notes" style={{ marginBottom: 16 }}>
          <Input.TextArea
            aria-label="Notes"
            placeholder="Notes"
            autoSize={{ minRows: 2, maxRows: 6 }}
            count={{
              max: EXPENSE_NOTES_MAX_LENGTH,
              show: ({ count, maxLength }) =>
                count >= NOTES_COUNTER_FROM ? `${count} / ${maxLength}` : null,
              exceedFormatter: (text, { max }) => text.slice(0, max),
            }}
          />
        </Form.Item>
        {/* Registered, so that the photos the expense already has reach `handleFinish` with the rest of the values. */}
        <Form.Item name="keptReceipts" hidden noStyle />
        <Form.Item name="categoryChosen" hidden noStyle />
        <Form.Item name="receipts" style={{ marginBottom: 0 }}>
          <ReceiptsField
            stored={keptReceipts}
            onStoredChange={(next) => form.setFieldValue('keptReceipts', next)}
            photoStore={photoService.open(datasetId)}
          />
        </Form.Item>
      </>
    )
  }

  return (
    <>
      <title>{`${heading} · OwnLedger`}</title>
      <Form
        form={form}
        className="expense-form"
        requiredMark={false}
        initialValues={startValues}
        onFinish={handleFinish}
        onValuesChange={handleValuesChange}
      >
        {renderHeader()}
        {renderGroupPicker(() => form.getFieldsValue(true) as FormValues)}
        <Divider style={{ margin: '16px 0' }} />
        {renderWhatAndHowMuch()}
        <Form.Item
          name="split"
          style={{ marginBottom: 0 }}
          help={liveSplitProblem ?? undefined}
          validateStatus={liveSplitProblem ? 'error' : undefined}
        >
          <SplitField members={group.members} amountMinor={amountMinor} currency={currency} />
        </Form.Item>
        <Divider style={{ margin: '16px 0' }} />
        {renderDetails()}
        {renderActions()}
      </Form>
    </>
  )
}
