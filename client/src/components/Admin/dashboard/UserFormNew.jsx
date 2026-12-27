import { AlertCircle, Mail, Phone, Save, Shield, User } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { cx, toneChip, type } from '../../../design/tokens';
import { Button, Input, Modal, Select } from '../../UI';

const MLM_LEVELS = [
  'Free',
  'Active Member',
  'Team Leader',
  'Assistant Manager',
  'Manager',
  'Zonal Head',
  'National Head Promoter'
];

const initialOf = (value) => String(value || '').trim().charAt(0);

/** One titled group of fields: an eyebrow with a hairline rule, then a grid. */
const FieldGroup = ({ title, children }) => (
  <fieldset className="min-w-0">
    <legend className="mb-3 w-full">
      <span className="flex items-center gap-3">
        <span className={type.eyebrow}>{title}</span>
        <span aria-hidden="true" className="h-px flex-1 bg-slate-200/80" />
      </span>
    </legend>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
  </fieldset>
);

const UserForm = ({ user, onSave, onCancel, mode = 'create' }) => {
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    mobile: '',
    mlmLevel: 'Free'
  });

  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  /* Display only: the message from a failed onSave, shown in the footer. */
  const [saveError, setSaveError] = useState('');
  const formId = useId();

  useEffect(() => {
    if (user && mode === 'edit') {
      setFormData({
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        email: user.email || '',
        mobile: user.mobile || '',
        mlmLevel: user.mlmLevel || 'Free'
      });
    }
  }, [user, mode]);

  const validateForm = () => {
    const newErrors = {};

    if (!formData.firstName.trim()) newErrors.firstName = 'First name is required';
    if (!formData.lastName.trim()) newErrors.lastName = 'Last name is required';
    if (!formData.email.trim()) newErrors.email = 'Email is required';
    if (!formData.mobile.trim()) newErrors.mobile = 'Mobile is required';

    // Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (formData.email && !emailRegex.test(formData.email)) {
      newErrors.email = 'Please enter a valid email address';
    }

    // Mobile validation
    const mobileRegex = /^\d{10}$/;
    if (formData.mobile && !mobileRegex.test(formData.mobile)) {
      newErrors.mobile = 'Mobile number must be 10 digits';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaveError('');

    if (!validateForm()) return;

    setLoading(true);
    try {
      await onSave(formData);
    } catch (error) {
      console.error('Error saving user:', error);
      setSaveError(
        error?.response?.data?.message ||
          error?.message ||
          'Something went wrong. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));

    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  /* ------------------------------ header copy ------------------------------ */
  const isCreate = mode === 'create';
  const fullName = [user?.firstName, user?.lastName]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' ');
  const initials = (initialOf(user?.firstName) + initialOf(user?.lastName)).toUpperCase();
  const storedLevel = user?.mlmLevel || 'Free';
  const levelChanged = !isCreate && user && formData.mlmLevel !== storedLevel;

  const title = (
    <span className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className={cx(
          'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold tracking-wide',
          toneChip.orange
        )}
      >
        {!isCreate && initials ? initials : <User className="h-5 w-5" />}
      </span>
      <span className="min-w-0">
        <span className="block">{isCreate ? 'Create user' : 'Edit user'}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium tracking-normal text-slate-500">
          {isCreate ? (
            'Add a new member to the system'
          ) : (
            <>
              <span className="break-words">{fullName || user?.email || 'Member'}</span>
              {user?.userId ? (
                <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-slate-600">
                  {user.userId}
                </span>
              ) : null}
            </>
          )}
        </span>
      </span>
    </span>
  );

  const footer = (
    <>
      {saveError ? (
        <div
          role="alert"
          className="flex w-full items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0 break-words">
            <span className="font-semibold">Couldn&apos;t save. </span>
            {saveError}
          </p>
        </div>
      ) : null}
      <Button
        variant="outline"
        onClick={onCancel}
        className="flex-1 py-3 sm:flex-none"
      >
        Cancel
      </Button>
      <Button
        type="submit"
        form={formId}
        icon={Save}
        loading={loading}
        className="flex-1 sm:flex-none"
      >
        {loading ? 'Saving…' : isCreate ? 'Create user' : 'Save changes'}
      </Button>
    </>
  );

  return (
    <Modal
      open
      onClose={onCancel}
      title={title}
      size="lg"
      footer={footer}
      bodyClassName="py-5"
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-6">
        <FieldGroup title="Personal details">
          <Input
            label="First name"
            name="firstName"
            value={formData.firstName}
            onChange={handleChange}
            error={errors.firstName}
            requiredMark
            placeholder="Enter first name"
          />
          <Input
            label="Last name"
            name="lastName"
            value={formData.lastName}
            onChange={handleChange}
            error={errors.lastName}
            requiredMark
            placeholder="Enter last name"
          />
        </FieldGroup>

        <FieldGroup title="Contact">
          <Input
            label="Email"
            name="email"
            type="email"
            icon={Mail}
            value={formData.email}
            onChange={handleChange}
            error={errors.email}
            requiredMark
            placeholder="Enter email address"
          />
          <Input
            label="Mobile"
            name="mobile"
            type="tel"
            icon={Phone}
            value={formData.mobile}
            onChange={handleChange}
            error={errors.mobile}
            requiredMark
            help="10 digits, no country code"
            placeholder="Enter mobile number"
          />
        </FieldGroup>

        <FieldGroup title="Account">
          <Select
            label="MLM level"
            name="mlmLevel"
            icon={Shield}
            value={formData.mlmLevel}
            onChange={handleChange}
            help={levelChanged ? `Currently ${storedLevel}` : undefined}
          >
            {MLM_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </Select>
        </FieldGroup>
      </form>
    </Modal>
  );
};

export default UserForm;
