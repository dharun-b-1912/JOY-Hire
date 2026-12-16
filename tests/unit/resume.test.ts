import { expect, test } from 'vitest'
import { resumeFields } from '@/lib/resume-fields'

const cv = `MURUGAN SELVAM
Mobile: +91 98765 43210   Email: Murugan.S@example.com
12 Gandhi Street, Hosur - 635109
Work Experience
Sri Balaji Engineering Pvt Ltd
CNC Operator
Jan 2019 - Dec 2021
Ashok Motors Ltd
VMC Operator
Jan 2022 - Dec 2024
Education
ITI Fitter, NCVT
Skills
CNC, VMC, Vernier
Languages Known
Tamil, English`

test('fills the candidate form from a factory CV, taking the most recent job', () => {
  expect(resumeFields(cv)).toMatchObject({
    full_name: 'Murugan Selvam',
    mobile: '9876543210',
    email: 'murugan.s@example.com',
    state: 'Tamil Nadu',
    pincode: '635109',
    qualification: 'ITI',
    specialization: 'Fitter',
    languages: 'Tamil, English',
    is_fresher: 'false',
    previous_employer: 'Ashok Motors Ltd',
    previous_designation: 'VMC Operator',
  })
  expect(resumeFields(cv).skills).toContain('Vernier')
})

test('stated years of experience become months', () => {
  expect(resumeFields('Ravi Kumar\n4.5 years of experience as a welder').experience_months).toBe('54')
})

test('a fresher stays a fresher', () => {
  const f = resumeFields('Asha Devi\nFresher, completed Diploma in 2026')
  expect(f.is_fresher).toBe('true')
  expect(f.qualification).toBe('Diploma')
})

test('nothing is invented when the text has nothing to find', () => {
  expect(resumeFields('')).toEqual({})
  expect(resumeFields('lorem ipsum dolor sit amet 12345')).toEqual({})
})
