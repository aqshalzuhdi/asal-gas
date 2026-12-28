@extends('layouts.app')

@section('title', 'Active Sessions - ' + appName)

@section('content')
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
        <h1 style="margin:0;">Active Sessions</h1>
        <a href="{{ url('/index') }}" style="color:#475569; text-decoration:none;">&larr; Back</a>
    </div>

    @if (typeof success !== 'undefined' && success)
        <div style="background:#dcfce7; border:1px solid #86efac; color:#166534; padding:12px 14px; border-radius:8px; margin-bottom:16px;">
            {{ success }}
        </div>
    @endif

    @if (typeof errorMessage !== 'undefined' && errorMessage)
        <div style="background:#fee2e2; border:1px solid #fca5a5; color:#991b1b; padding:12px 14px; border-radius:8px; margin-bottom:16px;">
            {{ errorMessage }}
        </div>
    @endif

    @if (typeof userId !== 'undefined' && userId)
        <form method="POST" action="{{ url('/sessions/revoke-all') }}" style="margin-bottom:16px;">
            @csrf
            <input type="hidden" name="user_id" value="{{ userId }}">
            <input type="hidden" name="session" value="{{ typeof currentSession !== 'undefined' ? currentSession : '' }}">
            <button type="submit" style="background:#0f172a; color:#ffffff; border:none; padding:8px 14px; border-radius:6px; cursor:pointer;">
                Revoke Other Devices
            </button>
        </form>
    @endif

    <table style="width:100%; border-collapse:collapse; border:1px solid #e2e8f0;">
        <thead>
            <tr style="background:#f8fafc; text-align:left;">
                <th style="padding:10px; border-bottom:1px solid #e2e8f0;">Device</th>
                <th style="padding:10px; border-bottom:1px solid #e2e8f0;">Status</th>
                <th style="padding:10px; border-bottom:1px solid #e2e8f0;">Access Expires</th>
                <th style="padding:10px; border-bottom:1px solid #e2e8f0;">Refresh Expires</th>
                <th style="padding:10px; border-bottom:1px solid #e2e8f0;">Action</th>
            </tr>
        </thead>
        <tbody>
            @if (!sessions || sessions.length === 0)
                <tr>
                    <td colspan="5" style="padding:16px; text-align:center; color:#64748b;">No active sessions found.</td>
                </tr>
            @else
                @for (var i = 0; i < sessions.length; i++)
                    <tr>
                        <td style="padding:10px; border-bottom:1px solid #e2e8f0;">{{ sessions[i].device_name }}</td>
                        <td style="padding:10px; border-bottom:1px solid #e2e8f0;">
                            @if (sessions[i].is_current)
                                <span style="background:#dcfce7; color:#166534; padding:2px 8px; border-radius:4px; font-size:12px;">Current</span>
                            @else
                                <span style="background:#e2e8f0; color:#334155; padding:2px 8px; border-radius:4px; font-size:12px;">Active</span>
                            @endif
                        </td>
                        <td style="padding:10px; border-bottom:1px solid #e2e8f0;">{{ sessions[i].access_expires_at || '-' }}</td>
                        <td style="padding:10px; border-bottom:1px solid #e2e8f0;">{{ sessions[i].expires_at || '-' }}</td>
                        <td style="padding:10px; border-bottom:1px solid #e2e8f0;">
                            <form method="POST" action="{{ url('/sessions/' + sessions[i].id + '/revoke') }}" style="margin:0;">
                                @csrf
                                <input type="hidden" name="user_id" value="{{ userId }}">
                                <input type="hidden" name="session" value="{{ typeof currentSession !== 'undefined' ? currentSession : '' }}">
                                <button type="submit" style="background:#fee2e2; color:#991b1b; border:1px solid #fca5a5; padding:4px 10px; border-radius:6px; cursor:pointer;">
                                    Revoke
                                </button>
                            </form>
                        </td>
                    </tr>
                @endfor
            @endif
        </tbody>
    </table>
@endsection
