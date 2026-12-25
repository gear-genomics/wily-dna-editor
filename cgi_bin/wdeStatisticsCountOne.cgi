#!/usr/bin/env python3

# Copyright (c) 2026
# Andreas Untergasser. All rights reserved.
#
#    This file is part of the the Wily DNA Editor suite and libraries.
#
#    The the Wily DNA Editor suite and libraries are free software;
#    you can redistribute them and/or modify them under the terms
#    of the GNU General Public License as published by the Free
#    Software Foundation; either version 2 of the License, or (at
#    your option) any later version.
#
#    This software is distributed in the hope that it will be useful,
#    but WITHOUT ANY WARRANTY; without even the implied warranty of
#    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
#    GNU General Public License for more details.
#
#    You should have received a copy of the GNU General Public License
#    along with this software (file gpl-2.0.txt in the source
#    distribution); if not, write to the Free Software
#    Foundation, Inc., 51 Franklin St, Fifth Floor, Boston, MA 02110-1301 USA
#
# THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
# "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
# LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
# A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
# OWNERS OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
# SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
# LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
# DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
# THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
# (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
# OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

# Usage counter, called by the editor as
#   wdeStatisticsCountOne.cgi?version=1.4.1
# Each call adds date, time and version as one line to a CSV file,
# one file per month, in the folder statistics_files next to this script.

import datetime
import fcntl
import os
import re
import urllib.parse

STAT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "statistics_files")


def read_version():
    # The version in the address of the call, "unknown" if there is none
    query = urllib.parse.parse_qs(os.environ.get("QUERY_STRING", ""))
    values = query.get("version", [""])
    version = values[0]
    # Only digits and dots, so nothing else gets into the file
    if re.fullmatch(r"[0-9]{1,3}(\.[0-9]{1,3}){0,3}", version):
        return version
    return "unknown"


def count_one(version):
    # Adds one line to the file of this month
    now = datetime.datetime.now()
    file_name = os.path.join(STAT_DIR, now.strftime("wilydnaeditor_%Y_%m.csv"))
    line = now.strftime("%Y-%m-%d,%H:%M:%S") + "," + version + "\n"
    os.makedirs(STAT_DIR, exist_ok=True)
    with open(file_name, "a") as stat_file:
        # Calls at the same moment wait here for each other
        fcntl.flock(stat_file, fcntl.LOCK_EX)
        if os.fstat(stat_file.fileno()).st_size == 0:
            stat_file.write("date,time,version\n")
        stat_file.write(line)


count_one(read_version())

print("Content-Type: text/plain")
print("Cache-Control: no-store")
print("Access-Control-Allow-Origin: *")
print()
print("Counted")
