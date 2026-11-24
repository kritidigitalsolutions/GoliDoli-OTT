# Flutter App - Account Deletion Request Integration Guide

This guide provides end-to-end instructions for implementing the **Account Deletion** feature in the Flutter mobile application for the **GoliDoli OTT** platform.

This implementation complies with **Google Play Store** and **Apple App Store** account deletion policies.

---

## 1. Overview & Flow

```mermaid
flowchart TD
    A[User opens Profile / Settings] --> B[Click 'Delete Account' option]
    B --> C{Check Existing Request Status<br/>GET /api/user/delete-account-request}
    C -->|Has Pending Request| D[Show Pending Request Banner / Screen<br/>with 'Cancel Request' button]
    D -->|User clicks Cancel| E[DELETE /api/user/delete-account-request]
    E --> F[Show Success & Reset View]
    C -->|No Pending Request| G[Show Deletion Confirmation & Reason Dialog/Screen]
    G --> H[User selects reasonCategory & enters reasonDetails]
    H --> I[Submit POST /api/user/delete-account-request]
    I --> J[Show Success Dialog: Request submitted for review]
    J --> K[Optionally log out user or update UI state]
```

---

## 2. API Specifications

**Base URL**: `https://<YOUR_BACKEND_DOMAIN>/api/user` (or via your configured environment base URL)

All endpoints require the user authentication token in the request header:
```http
Authorization: Bearer <USER_JWT_TOKEN>
Content-Type: application/json
```

---

### Endpoint 1: Submit Account Deletion Request
Submit a new account deletion request. If the user already has a pending request, it returns HTTP 400.

- **Method**: `POST`
- **Path**: `/api/user/delete-account-request` (or alias `/api/user/delete-account`)
- **Headers**:
  - `Authorization: Bearer <TOKEN>`
  - `Content-Type: application/json`
- **Request Body**:
```json
{
  "reasonCategory": "Privacy Concerns",
  "reasonDetails": "I am no longer using this account and want my data removed."
}
```

#### Allowed `reasonCategory` Values (Enum):
1. `"Privacy Concerns"`
2. `"No Longer Using"`
3. `"Too Expensive"`
4. `"Found Alternative"`
5. `"Security Concerns"`
6. `"Accidental Submission"`
7. `"App Performance"`
8. `"Billing Dispute"`
9. `"Other"`

> **Note**: `reasonDetails` is optional (String). If user chooses "Other", encourage them to type in `reasonDetails`.

#### Success Response (`201 Created`):
```json
{
  "success": true,
  "message": "Account deletion request submitted successfully. It will be reviewed by our team.",
  "request": {
    "_id": "6742f8b9e6...",
    "userId": "6732a...",
    "userName": "John Doe",
    "userEmail": "john@example.com",
    "userPhone": "+919876543210",
    "plan": "Premium",
    "reasonCategory": "Privacy Concerns",
    "reasonDetails": "I am no longer using this account and want my data removed.",
    "status": "Pending",
    "createdAt": "2026-11-24T10:30:00.000Z"
  }
}
```

#### Error Response - Already Pending (`400 Bad Request`):
```json
{
  "success": false,
  "message": "You already have a pending account deletion request under review.",
  "request": {
    "_id": "6742f8b9e6...",
    "status": "Pending"
  }
}
```

---

### Endpoint 2: Get Deletion Request Status
Fetches the user's latest deletion request to check if they have a pending request or past status.

- **Method**: `GET`
- **Path**: `/api/user/delete-account-request` (or alias `/api/user/delete-account`)
- **Headers**:
  - `Authorization: Bearer <TOKEN>`

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "hasRequest": true,
  "request": {
    "_id": "6742f8b9e6...",
    "status": "Pending",
    "reasonCategory": "Privacy Concerns",
    "reasonDetails": "I am no longer using this account...",
    "createdAt": "2026-11-24T10:30:00.000Z",
    "reviewedAt": null,
    "adminRemarks": ""
  }
}
```
*If user never submitted any request, `hasRequest` is `false` and `request` is `null`.*

---

### Endpoint 3: Cancel Pending Request
Allows the user to retract/cancel their deletion request before the admin approves/executes it.

- **Method**: `DELETE`
- **Path**: `/api/user/delete-account-request` (or alias `/api/user/delete-account`)
- **Headers**:
  - `Authorization: Bearer <TOKEN>`

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "message": "Pending account deletion request has been cancelled."
}
```

#### Error Response (`404 Not Found`):
```json
{
  "success": false,
  "message": "No pending account deletion request found to cancel"
}
```

---

## 3. Flutter Dart Models & API Service

### Model: `delete_account_request_model.dart`

```dart
class DeleteAccountRequestModel {
  final String id;
  final String status; // 'Pending', 'Approved', 'Rejected'
  final String reasonCategory;
  final String? reasonDetails;
  final DateTime? createdAt;
  final String? adminRemarks;

  DeleteAccountRequestModel({
    required this.id,
    required this.status,
    required this.reasonCategory,
    this.reasonDetails,
    this.createdAt,
    this.adminRemarks,
  });

  factory DeleteAccountRequestModel.fromJson(Map<String, dynamic> json) {
    return DeleteAccountRequestModel(
      id: json['_id'] ?? '',
      status: json['status'] ?? 'Pending',
      reasonCategory: json['reasonCategory'] ?? 'Other',
      reasonDetails: json['reasonDetails'],
      createdAt: json['createdAt'] != null
          ? DateTime.tryParse(json['createdAt'])
          : null,
      adminRemarks: json['adminRemarks'],
    );
  }
}
```

---

### Service: `account_deletion_service.dart`

```dart
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'delete_account_request_model.dart';

class AccountDeletionService {
  final String baseUrl;
  final String token;

  AccountDeletionService({required this.baseUrl, required this.token});

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $token',
      };

  /// 1. Check current deletion request status
  Future<DeleteAccountRequestModel?> checkStatus() async {
    final url = Uri.parse('$baseUrl/api/user/delete-account-request');
    final response = await http.get(url, headers: _headers);

    if (response.statusCode == 200) {
      final data = jsonDecode(response.body);
      if (data['success'] == true && data['hasRequest'] == true && data['request'] != null) {
        return DeleteAccountRequestModel.fromJson(data['request']);
      }
      return null;
    } else {
      throw Exception(jsonDecode(response.body)['message'] ?? 'Failed to check status');
    }
  }

  /// 2. Submit new account deletion request
  Future<DeleteAccountRequestModel> submitRequest({
    required String reasonCategory,
    String? reasonDetails,
  }) async {
    final url = Uri.parse('$baseUrl/api/user/delete-account-request');
    final body = jsonEncode({
      'reasonCategory': reasonCategory,
      'reasonDetails': reasonDetails ?? '',
    });

    final response = await http.post(url, headers: _headers, body: body);
    final data = jsonDecode(response.body);

    if (response.statusCode == 201 && data['success'] == true) {
      return DeleteAccountRequestModel.fromJson(data['request']);
    } else {
      throw Exception(data['message'] ?? 'Failed to submit request');
    }
  }

  /// 3. Cancel pending request
  Future<bool> cancelRequest() async {
    final url = Uri.parse('$baseUrl/api/user/delete-account-request');
    final response = await http.delete(url, headers: _headers);
    final data = jsonDecode(response.body);

    if (response.statusCode == 200 && data['success'] == true) {
      return true;
    } else {
      throw Exception(data['message'] ?? 'Failed to cancel request');
    }
  }
}
```

---

## 4. UI / UX Best Practices for Flutter

1. **Placement in App**:
   - Navigate to: **Settings** -> **Account** -> **Delete Account** (Red text / Warning icon).
   - Both Apple App Store (Guideline 5.1.1(v)) and Google Play require user-initiated account deletion to be easy to find.

2. **Confirmation Sheet / Screen**:
   - Show a clear warning banner:
     > *"Deleting your account is permanent. All your watchlist, watch history, subscriptions, and profile data will be permanently removed once approved."*
   - Provide a Dropdown/Radio list with the 9 `reasonCategory` choices.
   - Provide a multi-line TextField for `reasonDetails` (Optional, max 300 characters).

3. **Pending Status State**:
   - If user already has a `Pending` request:
     - Show: *"Your account deletion request is currently under review by our support team."*
     - Show: *"Submitted on: DD/MM/YYYY"*
     - Provide a prominent **"Cancel Deletion Request"** button.

4. **Post Submission**:
   - Show a confirmation dialog informing the user:
     > *"Your request has been received. Our team will review and process the deletion within 24–48 hours."*
   - Keep user logged in or give option to log out. If an admin approves and deletes the account on the dashboard, subsequent API calls from the app will receive a `401 / 404 Token Invalid` response, which should redirect the app back to the login screen.
